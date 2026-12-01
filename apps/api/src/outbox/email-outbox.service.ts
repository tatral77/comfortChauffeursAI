import { Injectable, Logger, OnModuleInit } from '@nestjs/common';
import { DatabaseService } from '../database/database.service';
import * as nodemailer from 'nodemailer';
import * as fs from 'fs';
import * as path from 'path';
import { BUSINESS_INFO } from '@comfort-chauffeurs/contracts';
import { THEME, LOGO_CID, esc, sectionTitle, detailsTable, messageBox, codeBox, emailLayout, plainFooter } from './email-theme';

// Inline logo (CID attachment). Falls back to a text wordmark when the file is missing.
const LOGO_PATH = path.resolve(__dirname, '../../assets/email-logo.png');

export interface EmailOutboxPayload {
  reference?: string;
  type?: 'booking' | 'contact_enquiry' | string;
  senderName?: string;
  senderEmail?: string;
  senderPhone?: string;
  subject?: string;
  rawContent?: string;
  fullData?: Record<string, any>;
  submittedAt?: string;
  /** Friendly emails (partner decisions): own heading, badge, button and plain-text body. */
  heading?: string;
  badge?: string;
  ctaLabel?: string;
  ctaUrl?: string;
  plainText?: string;
  [key: string]: any;
}

@Injectable()
export class EmailOutboxService implements OnModuleInit {
  private readonly logger = new Logger(EmailOutboxService.name);
  private transporter: nodemailer.Transporter | null = null;
  private workerRunning = false;
  private simulateOutage = false;
  private readonly workerId = `worker-${process.pid}-${Math.random().toString(36).slice(2, 8)}`;

  constructor(private readonly db: DatabaseService) {}

  onModuleInit() {
    this.setupTransporter();
    // Start background polling worker every 5 seconds
    setInterval(() => {
      this.processOutbox().catch((err) => {
        this.logger.error('Error in outbox background loop:', err);
      });
    }, 5000);
  }

  setSimulateOutage(value: boolean) {
    this.simulateOutage = value;
  }

  getSimulateOutage(): boolean {
    return this.simulateOutage;
  }

  private setupTransporter() {
    const isTestMode = process.env.EMAIL_TEST_MODE === 'true';
    const host = process.env.SMTP_HOST;

    if (this.usesResend()) {
      this.logger.log('Email provider: Resend (HTTPS API). Set EMAIL_PROVIDER=smtp to go back to the mail server.');
      this.transporter = nodemailer.createTransport({ streamTransport: true, buffer: true });
    } else if (host && !isTestMode) {
      const port = parseInt(process.env.SMTP_PORT || '465', 10);
      const secure = process.env.SMTP_SECURE === 'true' || port === 465;

      this.transporter = nodemailer.createTransport({
        host,
        port,
        secure,
        auth: {
          user: process.env.SMTP_USER,
          pass: process.env.SMTP_PASSWORD
        },
        connectionTimeout: 15000,
        greetingTimeout: 15000,
        socketTimeout: 30000
      });
      this.logger.log(`Configured production SMTP transport (${host}:${port}, secure=${secure})`);
    } else {
      // In-memory stream / test transport for deterministic testing and local dev
      this.transporter = nodemailer.createTransport({
        streamTransport: true,
        newline: 'windows',
        buffer: true
      });
      this.logger.log('Configured test transport (local test mode / deterministic)');
    }
  }

  escapeHtml(str: string): string {
    return str
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
      .replace(/'/g, '&#039;');
  }

  sanitizeHeader(value: string): string {
    return value.replace(/[\r\n]/g, ' ').trim();
  }

  async processOutbox(): Promise<number> {
    if (this.workerRunning) return 0;
    this.workerRunning = true;

    let processedCount = 0;

    try {
      // Lease rows with SKIP LOCKED so several API/worker instances never send the same mail.
      const pendingRes = await this.db.query(
        `UPDATE email_outbox
         SET locked_by = $1, locked_until = NOW() + INTERVAL '2 minutes'
         WHERE id IN (
           SELECT id FROM email_outbox
           WHERE status IN ('pending', 'failed')
             AND next_attempt_at <= NOW()
             AND attempts < max_attempts
             AND (locked_until IS NULL OR locked_until < NOW())
           ORDER BY created_at ASC
           LIMIT 10
           FOR UPDATE SKIP LOCKED
         )
         RETURNING *`,
        [this.workerId]
      );

      for (const item of pendingRes.rows) {
        processedCount++;
        await this.deliverItem(item);
      }
    } catch (err: any) {
      this.logger.error('Failed to query outbox records:', err.message);
    } finally {
      this.workerRunning = false;
    }

    return processedCount;
  }

  /**
   * Reserved and test domains (RFC 2606/6761) can never be real mailboxes. Demo accounts and automated
   * tests use them, so when real email is switched on we suppress them instead of sending junk and
   * collecting bounces on the business mailbox. EMAIL_ALLOW_RESERVED_DOMAINS=true disables this.
   */
  private isReservedTestRecipient(address: string): boolean {
    const domain = (address.split('@').pop() || '').toLowerCase().trim();
    return (
      /(^|\.)(example\.(com|net|org)|invalid|test|example|localhost)$/.test(domain) ||
      domain === 'localhost'
    );
  }

  async deliverItem(item: any): Promise<boolean> {
    const payload: EmailOutboxPayload =
      typeof item.payload === 'object' ? item.payload : JSON.parse(item.payload);

    // Real email mode only: skip addresses that cannot exist
    if (
      process.env.EMAIL_TEST_MODE !== 'true' &&
      process.env.EMAIL_ALLOW_RESERVED_DOMAINS !== 'true' &&
      this.isReservedTestRecipient(String(item.recipient || ''))
    ) {
      await this.db.query(
        `UPDATE email_outbox
         SET status = 'suppressed', last_error = 'Not sent: reserved/test domain', locked_by = NULL, locked_until = NULL, updated_at = NOW()
         WHERE id = $1`,
        [item.id]
      );
      this.logger.warn(`Outbox email ${item.id} suppressed (test/reserved domain recipient).`);
      return true;
    }

    // If outage simulation is active, trigger failure
    if (this.simulateOutage) {
      await this.recordFailure(item, new Error('Simulated SMTP transport connection timeout'));
      return false;
    }

    try {
      const fromEmail = process.env.EMAIL_FROM || 'info@comfortchauffeur.com';
      const isTestMode = process.env.EMAIL_TEST_MODE === 'true';
      const toRecipient =
        (isTestMode && process.env.EMAIL_TEST_TO)
          ? process.env.EMAIL_TEST_TO
          : (item.recipient || process.env.CONTACT_TO_EMAIL || 'info@comfortchauffeur.com');

      // Safe subject line without header injection
      const safeSubject = this.sanitizeHeader(item.subject || 'Comfort Chauffeurs Notification');
      const safeReplyTo = this.sanitizeHeader(item.reply_to || payload.senderEmail || fromEmail);

      const isQuote =
        (item.template && item.template.toLowerCase().includes('quote')) ||
        (payload.type && payload.type.toString().toLowerCase().includes('quote'));

      const hasLogo = fs.existsSync(LOGO_PATH);
      const plainText = isQuote
        ? this.buildQuotationPlainText(payload, item)
        : payload.plainText
          ? `${payload.plainText}${plainFooter()}`
          : this.buildDefaultPlainText(payload, item);

      const htmlContent = isQuote
        ? this.renderQuotationEmail(payload, item, hasLogo)
        : this.renderLuxuryEmail(payload, item, hasLogo);

      if (!this.transporter) {
        this.setupTransporter();
      }

      // EMAIL_PROVIDER=resend sends over HTTPS through Resend; the default (smtp) uses the mail server settings below.
      if (this.usesResend()) {
        const id = await this.sendViaResend({ from: `"Comfort Chauffeurs" <${fromEmail}>`, to: toRecipient, replyTo: safeReplyTo, subject: safeSubject, text: plainText, html: htmlContent, withLogo: hasLogo });
        return this.markSent(item, id);
      }

      const info = await this.transporter!.sendMail({
        from: `"Comfort Chauffeurs" <${fromEmail}>`,
        to: toRecipient,
        replyTo: safeReplyTo,
        subject: safeSubject,
        text: plainText,
        html: htmlContent,
        attachments: hasLogo
          ? [{ filename: 'comfort-chauffeurs-logo.png', path: LOGO_PATH, cid: LOGO_CID, contentDisposition: 'inline' as const }]
          : []
      });

      return this.markSent(item, info.messageId);
    } catch (err: any) {
      await this.recordFailure(item, err);
      return false;
    }
  }

  /** True when real email goes through Resend instead of the SMTP server. Test mode never uses it. */
  private usesResend(): boolean {
    return (process.env.EMAIL_PROVIDER || 'smtp').toLowerCase() === 'resend' && process.env.EMAIL_TEST_MODE !== 'true';
  }

  /** Resend's HTTPS API (no mail ports needed). The logo goes as an inline image the email refers to by its content id. */
  private async sendViaResend(m: { from: string; to: string; replyTo: string; subject: string; text: string; html: string; withLogo: boolean }): Promise<string> {
    const key = process.env.RESEND_API_KEY;
    if (!key) throw new Error('RESEND_API_KEY is not set (EMAIL_PROVIDER=resend).');
    const body: Record<string, any> = { from: m.from, to: [m.to], reply_to: m.replyTo, subject: m.subject, text: m.text, html: m.html };
    if (m.withLogo) body.attachments = [{ filename: 'comfort-chauffeurs-logo.png', content: fs.readFileSync(LOGO_PATH).toString('base64'), content_id: LOGO_CID }];
    const res = await fetch('https://api.resend.com/emails', {
      method: 'POST',
      headers: { Authorization: `Bearer ${key}`, 'Content-Type': 'application/json' },
      body: JSON.stringify(body),
      signal: AbortSignal.timeout(20000)
    });
    const json: any = await res.json().catch(() => ({}));
    if (!res.ok) throw new Error(`Resend refused the email (${res.status}): ${json?.message || json?.name || 'unknown error'}`);
    return String(json.id || `resend-${Date.now()}`);
  }

  private async markSent(item: any, providerMessageId?: string): Promise<boolean> {
    {
      const messageId = providerMessageId || `test-msg-${Date.now()}`;
      await this.db.query(
        `UPDATE email_outbox
         SET status = 'sent',
             attempts = attempts + 1,
             provider_message_id = $1,
             sent_at = NOW(),
             last_error = NULL,
             locked_by = NULL,
             locked_until = NULL,
             payload = CASE WHEN $3::boolean AND template IN ('claim_verification', 'email_verification', 'password_reset')
                            THEN jsonb_build_object('type', payload->>'type', 'redacted', true)
                            ELSE payload END,
             updated_at = NOW()
         WHERE id = $2`,
        [messageId, item.id, process.env.EMAIL_TEST_MODE !== 'true']
      );

      this.logger.log(`Outbox email ${item.id} successfully sent (Message-ID: ${messageId})`);
      return true;
    }
  }

  private async recordFailure(item: any, err: any) {
    const nextAttempts = item.attempts + 1;
    const isExhausted = nextAttempts >= item.max_attempts;
    // Exponential backoff: 30s, 90s, 270s... capped at 30 minutes, so a mail-server outage of hours is waited out.
    const backoffSeconds = Math.min(Math.pow(3, nextAttempts) * 10, 30 * 60);
    const nextAttemptAt = new Date(Date.now() + backoffSeconds * 1000);
    const newStatus = isExhausted ? 'exhausted' : 'failed';

    this.logger.warn(
      `Outbox delivery failed for ${item.id} (attempt ${nextAttempts}/${item.max_attempts}): ${err.message}`
    );

    try {
      await this.db.query(
        `UPDATE email_outbox
         SET status = $1,
             attempts = $2,
             next_attempt_at = $3,
             last_error = $4,
             locked_by = NULL,
             locked_until = NULL,
             updated_at = NOW()
         WHERE id = $5`,
        [newStatus, nextAttempts, nextAttemptAt, err.message, item.id]
      );
    } catch (updateErr: any) {
      this.logger.error('Failed to update outbox failure status:', updateErr.message);
    }
  }

  private renderLuxuryEmail(payload: EmailOutboxPayload, item: any, hasLogo = false): string {
    const ref = payload.reference || payload.invoiceNumber || payload.receiptNumber || '';
    const rawType = (payload.type || payload.event || item.template || 'notification').toString().toLowerCase();
    const template = String(item.template || '').toLowerCase();
    const submitted = payload.submittedAt ? new Date(payload.submittedAt) : new Date();
    const dateLine = submitted.toLocaleString('en-GB', {
      dateStyle: 'medium',
      timeStyle: 'short',
      timeZone: 'Europe/London'
    });
    const sName = payload.senderName || payload.customerName || '';
    const sEmail = payload.senderEmail || payload.customerEmail || '';
    const fullData = (payload.fullData && typeof payload.fullData === 'object') ? payload.fullData : {};
    const sPhone = payload.senderPhone || fullData.phone || fullData.bookerPhone || '';
    const webBaseUrl = process.env.WEB_BASE_URL || 'https://comfortchauffeur.com';
    const bodyText = String(payload.rawContent || payload.message || '');

    let title = 'Notification';
    let badge = 'Notice';
    let clientFacing = true;

    if (rawType.includes('partner_decision')) {
      title = payload.heading || 'Your application';
      badge = payload.badge || 'Partner application';
    } else if (rawType.includes('booking_acknowledgment') || rawType.includes('booking_customer')) {
      title = 'Booking Request Received';
      badge = 'Client confirmation';
    } else if (rawType.includes('booking')) {
      title = 'New Booking Request';
      badge = 'Office notice';
      clientFacing = false;
    } else if (rawType.includes('contact_acknowledgement') || rawType.includes('contact_ack')) {
      title = 'Thank You For Contacting Us';
      badge = 'Enquiry received';
    } else if (rawType.includes('contact')) {
      title = 'New Website Enquiry';
      badge = 'Office notice';
      clientFacing = false;
    } else if (rawType.includes('acceptance_confirmation')) {
      title = 'Quotation Accepted';
      badge = 'Client confirmation';
    } else if (rawType.includes('quote_accepted')) {
      title = 'Quotation Accepted by Client';
      badge = 'Office notice';
      clientFacing = false;
    } else if (rawType.includes('password_reset')) {
      title = 'Reset Your Password';
      badge = 'Account security';
    } else if (rawType.includes('verification')) {
      title = 'Verify Your Email';
      badge = 'Account security';
    } else if (rawType.includes('payment_link')) {
      title = 'Your Secure Payment Link';
      badge = 'Payment';
    } else if (rawType.includes('refund')) {
      title = 'Refund Update';
      badge = 'Refund';
    } else if (rawType.includes('payment')) {
      title = 'Payment Receipt';
      badge = 'Receipt';
    }

    const money = (pence: unknown) => `£${(Number(pence) / 100).toFixed(2)}`;
    const rows: Array<{ label: string; value: string; highlight?: boolean }> = [];
    const add = (label: string, value: unknown, highlight = false) => {
      if (value === undefined || value === null || value === '') return;
      rows.push({ label, value: String(value), highlight });
    };

    add('Vehicle', fullData.vehicleDisplayName, true);
    add('Service', fullData.serviceType ? String(fullData.serviceType).replace(/[_-]/g, ' ').toUpperCase() : '');
    add('Pickup', fullData.pickupAddress ? `${fullData.pickupAddress}${fullData.pickupDateTime ? ` (${fullData.pickupDateTime})` : ''}` : '');
    add('Drop-off', fullData.dropoffAddress ? `${fullData.dropoffAddress}${fullData.requestedDropoffDateTime ? ` (${fullData.requestedDropoffDateTime})` : ''}` : '');
    if (fullData.passengers !== undefined) {
      add('Passengers and luggage', `${fullData.passengers} passenger(s), ${fullData.largeSuitcases || 0} large, ${fullData.cabinBags || 0} cabin`);
    }
    add('Duration', fullData.hourlyHours ? `${fullData.hourlyHours} hours as directed` : '');
    if (fullData.airportDetails && typeof fullData.airportDetails === 'object') {
      const ap = fullData.airportDetails;
      if (ap.airport || ap.flightNumber) {
        add('Flight', `${ap.airline || ''} ${ap.flightNumber || ''} (${ap.airport || ''} ${ap.terminal || ''})`.replace(/\s+/g, ' ').trim());
      }
      if (ap.meetAndGreetRequested && ap.signboardName) add('Meet and greet', `Signboard: ${ap.signboardName}`);
    }
    add('Quoted total', fullData.totalFormatted ? (String(fullData.totalFormatted).startsWith('£') ? fullData.totalFormatted : `£${fullData.totalFormatted}`) : '', true);
    add('Valid until', fullData.expiresAt);
    add('Amount paid', fullData.amountPence ? money(fullData.amountPence) : '', true);
    add('Payment status', fullData.paymentStatus ? String(fullData.paymentStatus).toUpperCase() : '', true);

    const token = fullData.token || payload.token;
    const firstUrl = (bodyText.match(/https?:\/\/[^\s<>"]+/) || [])[0];

    let content = '';
    if (!clientFacing && (sName || sEmail || sPhone)) {
      content += `<div style="margin:0 0 22px 0;">${sectionTitle('Client')}${detailsTable([
        { label: 'Name', value: sName },
        { label: 'Email', value: sEmail },
        { label: 'Phone', value: String(sPhone) }
      ])}</div>`;
    }
    if (token) content += codeBox(String(token), 'This code expires in 15 minutes. Never share it with anyone.');
    if (bodyText) content += messageBox(clientFacing ? 'Summary' : 'Details', bodyText);
    if (rows.length) content += `<div style="margin:22px 0;">${sectionTitle('Journey and request details')}${detailsTable(rows)}</div>`;

    let cta: { label: string; url: string } | undefined;
    if (rawType.includes('password_reset') && firstUrl) cta = { label: 'Reset password', url: firstUrl };
    else if (rawType.includes('verification') && firstUrl) cta = { label: 'Verify email', url: firstUrl };
    else if (rawType.includes('payment_link') && firstUrl) cta = { label: 'Pay securely', url: firstUrl };
    else if (payload.ctaUrl) cta = { label: payload.ctaLabel || 'Open', url: String(payload.ctaUrl) };
    else if (clientFacing && !token) cta = { label: 'Contact us', url: BUSINESS_INFO.emailMailto };

    if (clientFacing && !token) {
      content += `<p style="font-family:${'Mulish, Arial, sans-serif'};font-size:13px;color:${THEME.muted};line-height:1.7;margin:22px 0 0 0;">Need to change anything? Call <a href="${esc(BUSINESS_INFO.phoneTel)}" style="color:${THEME.gold};text-decoration:none;">${esc(BUSINESS_INFO.phone)}</a> or reply to this email${template ? '' : ''} and quote your reference.</p>`;
    }

    return emailLayout({
      title,
      badge,
      reference: ref,
      dateLine,
      contentHtml: content,
      cta,
      hasLogo,
      webBaseUrl,
      preheader: bodyText.split('\n').find((l) => l.trim()) || title
    });
  }

  private buildDefaultPlainText(payload: EmailOutboxPayload, item: any): string {
    const ref = payload.reference || payload.invoiceNumber || payload.receiptNumber || 'N/A';
    const pType = (payload.type || payload.event || 'notification').toString().toUpperCase();
    const subAt = payload.submittedAt || new Date().toISOString();
    const sName = payload.senderName || payload.customerName || 'Client';
    const sEmail = payload.senderEmail || payload.customerEmail || item.recipient || '';
    const rawBody = payload.rawContent || payload.message || JSON.stringify(payload, null, 2);

    let plainText = `COMFORT CHAUFFEURS — NOTIFICATION\n`;
    plainText += `Reference: ${ref}\n`;
    plainText += `Type: ${pType}\n`;
    plainText += `Submitted At: ${subAt}\n`;
    plainText += `Name: ${sName}\n`;
    plainText += `Email: ${sEmail}\n`;
    if (payload.senderPhone) plainText += `Phone: ${payload.senderPhone}\n`;
    plainText += `\n--- USER MESSAGE / CONTENT ---\n\n`;
    plainText += rawBody;
    plainText += `\n\n--- FULL STRUCTURED DETAILS ---\n`;
    plainText += JSON.stringify(payload.fullData || payload, null, 2);
    return plainText + plainFooter();
  }

  private buildQuotationPlainText(payload: EmailOutboxPayload, item: any): string {
    const fullData = (payload.fullData && typeof payload.fullData === 'object') ? payload.fullData : payload;
    const ref = payload.reference || fullData.publicReference || fullData.reference || 'N/A';
    const version = fullData.versionNumber || payload.versionNumber || 1;
    const clientName = fullData.customerName || payload.senderName || payload.customerName || 'Client';
    const expiresAt = fullData.expiresAtFormatted || fullData.expiresAt || payload.expiresAt || '';
    const itinerary = fullData.itinerary || {};
    const lines = Array.isArray(fullData.lines) ? fullData.lines : [];
    const webBaseUrl = process.env.WEB_BASE_URL || 'https://comfortchauffeur.com';
    const reviewUrl = fullData.reviewUrl || payload.reviewUrl || `${webBaseUrl}/customer/quotes/${fullData.quoteId || payload.quoteId || ''}`;
    const gbp = (p: number) => `£${(p / 100).toFixed(2)}`;

    let text = `COMFORT CHAUFFEURS — QUOTATION\n\n`;
    text += `Reference: ${ref} (version ${version})\n`;
    text += `Prepared for: ${clientName}\n`;
    if (expiresAt) text += `Valid until: ${expiresAt}\n`;

    text += `\nJOURNEY\n`;
    if (itinerary.vehicle) text += `Vehicle: ${itinerary.vehicle}\n`;
    if (itinerary.serviceType) text += `Service: ${String(itinerary.serviceType).replace(/[_-]/g, ' ').toUpperCase()}\n`;
    if (itinerary.pickupAddress) text += `Pickup: ${itinerary.pickupAddress}${itinerary.pickupAt ? ` (${itinerary.pickupAt})` : ''}\n`;
    if (itinerary.dropoffAddress) text += `Drop-off: ${itinerary.dropoffAddress}${itinerary.requestedDropoffAt ? ` (${itinerary.requestedDropoffAt})` : ''}\n`;
    if (itinerary.passengers !== undefined) text += `Passengers and luggage: ${itinerary.passengers} passenger(s), ${itinerary.largeSuitcases || 0} large, ${itinerary.cabinBags || 0} cabin\n`;
    if (itinerary.flightNumber) text += `Flight: ${itinerary.airline || ''} ${itinerary.flightNumber} (${itinerary.airport || ''} ${itinerary.terminal || ''})\n`;
    if (itinerary.signboardName) text += `Signboard name: ${itinerary.signboardName}\n`;

    text += `\nPRICE\n`;
    for (const l of lines) {
      text += `- ${l.description || 'Chauffeur service'} x${l.quantity || 1}: ${gbp(l.totalPricePence || 0)}\n`;
    }
    if (fullData.subtotalPence !== undefined) text += `Subtotal: ${gbp(fullData.subtotalPence)}\n`;
    if (fullData.vatPence) text += `VAT: ${gbp(fullData.vatPence)}\n`;
    if (fullData.discountPence) text += `Discount: -${gbp(fullData.discountPence)}\n`;
    const total = fullData.totalFormatted || (fullData.totalPence !== undefined ? gbp(fullData.totalPence) : 'N/A');
    text += `TOTAL: ${String(total).startsWith('£') ? total : `£${total}`}\n`;

    const inclusions = Array.isArray(fullData.inclusions) ? fullData.inclusions : [];
    if (inclusions.length) {
      text += `\nINCLUDED\n`;
      for (const inc of inclusions) text += `- ${inc}\n`;
    }
    const exclusions = Array.isArray(fullData.exclusions) ? fullData.exclusions : [];
    if (exclusions.length) {
      text += `\nNOT INCLUDED\n`;
      for (const exc of exclusions) text += `- ${exc}\n`;
    }

    text += `\nReview and accept your quotation online:\n${reviewUrl}\n`;
    return text + plainFooter();
  }

  private renderQuotationEmail(payload: EmailOutboxPayload, item: any, hasLogo = false): string {
    const fullData = (payload.fullData && typeof payload.fullData === 'object') ? payload.fullData : payload;
    const ref = payload.reference || fullData.publicReference || fullData.reference || '';
    const version = fullData.versionNumber || payload.versionNumber || 1;
    const clientName = fullData.customerName || payload.senderName || payload.customerName || '';
    const expiresAt = fullData.expiresAtFormatted || fullData.expiresAt || payload.expiresAt || '';
    const submitted = payload.submittedAt ? new Date(payload.submittedAt) : new Date();
    const dateLine = `Issued ${submitted.toLocaleString('en-GB', { dateStyle: 'medium', timeZone: 'Europe/London' })}`;
    const webBaseUrl = process.env.WEB_BASE_URL || 'https://comfortchauffeur.com';
    const reviewUrl = fullData.reviewUrl || payload.reviewUrl || `${webBaseUrl}/customer/quotes/${fullData.quoteId || payload.quoteId || ''}`;
    const itinerary = fullData.itinerary || {};
    const lines = Array.isArray(fullData.lines) ? fullData.lines : [];
    const gbp = (p: number) => `£${(p / 100).toFixed(2)}`;

    const subtotalPence = fullData.subtotalPence !== undefined ? Number(fullData.subtotalPence) : 0;
    const vatPence = Number(fullData.vatPence || 0);
    const discountPence = Number(fullData.discountPence || 0);
    const totalPence = fullData.totalPence !== undefined ? Number(fullData.totalPence) : subtotalPence + vatPence - discountPence;
    const totalText = fullData.totalFormatted
      ? (String(fullData.totalFormatted).startsWith('£') ? String(fullData.totalFormatted) : `£${fullData.totalFormatted}`)
      : gbp(totalPence);

    const cellBase = `padding:11px 10px;border-bottom:1px solid ${THEME.border};font-family:Mulish,Arial,sans-serif;font-size:13px;`;
    const head = (label: string, align = 'left') =>
      `<th align="${align}" style="padding:11px 10px;background-color:${THEME.head};color:${THEME.muted};font-family:Mulish,Arial,sans-serif;font-size:11px;font-weight:700;text-transform:uppercase;letter-spacing:1px;text-align:${align};">${label}</th>`;

    const lineRows = lines.length
      ? lines.map((l: any) => {
          const unit = l.unitPricePence !== undefined ? gbp(l.unitPricePence) : '-';
          const amount = l.totalPricePence !== undefined ? gbp(l.totalPricePence) : unit;
          return `<tr>
  <td style="${cellBase}color:${THEME.strong};">${esc(l.description || 'Chauffeur service')}</td>
  <td align="center" style="${cellBase}color:${THEME.muted};">${esc(l.quantity || 1)}</td>
  <td align="right" style="${cellBase}color:${THEME.muted};">${unit}</td>
  <td align="right" style="${cellBase}color:${THEME.gold};font-weight:700;">${amount}</td>
</tr>`;
        }).join('')
      : `<tr><td colspan="3" style="${cellBase}color:${THEME.strong};">Chauffeur service${itinerary.vehicle ? ` (${esc(itinerary.vehicle)})` : ''}</td><td align="right" style="${cellBase}color:${THEME.gold};font-weight:700;">${esc(totalText)}</td></tr>`;

    const sumRow = (label: string, value: string, color: string = THEME.strong) =>
      `<tr><td colspan="3" align="right" style="padding:8px 14px;color:${THEME.muted};font-family:Mulish,Arial,sans-serif;font-size:11px;text-transform:uppercase;letter-spacing:1px;">${label}</td><td align="right" style="padding:8px 14px;color:${color};font-family:Mulish,Arial,sans-serif;font-size:13px;font-weight:700;">${value}</td></tr>`;

    const priceTable = `<table role="presentation" width="100%" cellspacing="0" cellpadding="0" border="0" bgcolor="${THEME.panel}" style="width:100%;border-collapse:collapse;background-color:${THEME.panel};border:1px solid ${THEME.border};">
<tr>${head('Description')}${head('Qty', 'center')}${head('Rate', 'right')}${head('Amount', 'right')}</tr>
${lineRows}
${subtotalPence ? sumRow('Subtotal', gbp(subtotalPence)) : ''}
${vatPence > 0 ? sumRow('VAT', gbp(vatPence)) : ''}
${discountPence > 0 ? sumRow('Discount', `-${gbp(discountPence)}`, THEME.positive) : ''}
<tr><td colspan="3" align="right" bgcolor="${THEME.goldTint}" style="padding:14px;background-color:${THEME.goldTint};border-top:1px solid ${THEME.gold};color:${THEME.gold};font-family:Mulish,Arial,sans-serif;font-size:12px;font-weight:700;text-transform:uppercase;letter-spacing:1.4px;">Total (GBP)</td><td align="right" bgcolor="${THEME.goldTint}" style="padding:14px;background-color:${THEME.goldTint};border-top:1px solid ${THEME.gold};color:${THEME.gold};font-family:Taviraj,Georgia,serif;font-size:20px;font-weight:700;">${esc(totalText)}</td></tr>
</table>`;

    const journeyRows: Array<{ label: string; value: string; highlight?: boolean; html?: boolean }> = [];
    const addRow = (label: string, value: unknown, highlight = false) => {
      if (value === undefined || value === null || value === '') return;
      journeyRows.push({ label, value: String(value), highlight });
    };
    addRow('Vehicle', itinerary.vehicle || fullData.vehicleDisplayName, true);
    addRow('Service', (itinerary.serviceType || fullData.serviceType || '').toString().replace(/[_-]/g, ' ').toUpperCase());
    addRow('Pickup', itinerary.pickupAddress ? `${itinerary.pickupAddress}${itinerary.pickupAt ? ` — ${itinerary.pickupAt}` : ''}` : '');
    addRow('Drop-off', itinerary.dropoffAddress ? `${itinerary.dropoffAddress}${itinerary.requestedDropoffAt ? ` — ${itinerary.requestedDropoffAt}` : ''}` : '');
    if (itinerary.passengers !== undefined) {
      addRow('Passengers and luggage', `${itinerary.passengers} passenger(s), ${itinerary.largeSuitcases || 0} large, ${itinerary.cabinBags || 0} cabin`);
    }
    if (itinerary.flightNumber || itinerary.airport) {
      addRow('Flight', `${itinerary.airline || ''} ${itinerary.flightNumber || ''} (${itinerary.airport || ''} ${itinerary.terminal || ''})`.replace(/\s+/g, ' ').trim());
    }
    addRow('Signboard name', itinerary.signboardName);

    const list = (items: unknown, marker: string, color: string) =>
      (Array.isArray(items) ? items : [])
        .map((t: string) => `<tr><td valign="top" width="22" style="padding:3px 0;color:${color};font-family:Mulish,Arial,sans-serif;font-size:14px;font-weight:700;">${marker}</td><td style="padding:3px 0;color:${THEME.text};font-family:Mulish,Arial,sans-serif;font-size:13.5px;line-height:1.5;">${esc(t)}</td></tr>`)
        .join('');
    const incl = list(fullData.inclusions, '&#10003;', THEME.gold);
    const excl = list(fullData.exclusions, '&ndash;', THEME.muted);

    let content = '';
    if (expiresAt) {
      content += `<div style="background-color:${THEME.goldTint};border:1px solid ${THEME.goldBorder};padding:12px 16px;margin:0 0 22px 0;font-family:Mulish,Arial,sans-serif;font-size:13px;color:${THEME.text};line-height:1.6;"><strong style="color:${THEME.gold};">Valid until</strong> ${esc(expiresAt)}</div>`;
    }
    content += `<p style="font-family:Mulish,Arial,sans-serif;font-size:14.5px;color:${THEME.text};line-height:1.7;margin:0 0 22px 0;">${clientName ? `Dear ${esc(clientName)},<br><br>` : ''}Thank you for choosing Comfort Chauffeurs. Your quotation for the journey below is ready to review.${version > 1 ? ` This is version ${esc(version)} and replaces any earlier quotation for this booking.` : ''}</p>`;
    if (journeyRows.length) content += `<div style="margin:22px 0;">${sectionTitle('Your journey')}${detailsTable(journeyRows)}</div>`;
    content += `<div style="margin:22px 0;">${sectionTitle('Price')}${priceTable}</div>`;
    if (incl) content += `<div style="margin:22px 0;">${sectionTitle('Included')}<table role="presentation" cellspacing="0" cellpadding="0" border="0">${incl}</table></div>`;
    if (excl) content += `<div style="margin:22px 0;">${sectionTitle('Not included')}<table role="presentation" cellspacing="0" cellpadding="0" border="0">${excl}</table></div>`;
    content += `<p style="font-family:Mulish,Arial,sans-serif;font-size:13px;color:${THEME.muted};line-height:1.7;margin:22px 0 0 0;">To change timings or discuss anything else, call <a href="${esc(BUSINESS_INFO.phoneTel)}" style="color:${THEME.gold};text-decoration:none;">${esc(BUSINESS_INFO.phone)}</a> or reply to this email.</p>`;

    return emailLayout({
      title: 'Your Chauffeur Quotation',
      badge: `Quotation${version > 1 ? ` · version ${version}` : ''}`,
      reference: ref,
      dateLine,
      contentHtml: content,
      cta: { label: 'Review quotation', url: reviewUrl },
      hasLogo,
      webBaseUrl,
      preheader: `Your quotation is ${totalText}${expiresAt ? `, valid until ${expiresAt}` : ''}.`
    });
  }
}
