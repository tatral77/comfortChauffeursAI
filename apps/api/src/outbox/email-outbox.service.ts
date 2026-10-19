import { Injectable, Logger, OnModuleInit } from '@nestjs/common';
import { DatabaseService } from '../database/database.service';
import * as nodemailer from 'nodemailer';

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

    if (host && !isTestMode) {
      const port = parseInt(process.env.SMTP_PORT || '465', 10);
      const secure = process.env.SMTP_SECURE === 'true' || port === 465;

      this.transporter = nodemailer.createTransport({
        host,
        port,
        secure,
        auth: {
          user: process.env.SMTP_USER,
          pass: process.env.SMTP_PASSWORD
        }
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

      const plainText = isQuote
        ? this.buildQuotationPlainText(payload, item)
        : this.buildDefaultPlainText(payload, item);

      const htmlContent = isQuote
        ? this.renderQuotationEmail(payload, item)
        : this.renderLuxuryEmail(payload, item);

      if (!this.transporter) {
        this.setupTransporter();
      }

      const info = await this.transporter!.sendMail({
        from: `"Comfort Chauffeurs" <${fromEmail}>`,
        to: toRecipient,
        replyTo: safeReplyTo,
        subject: safeSubject,
        text: plainText,
        html: htmlContent
      });

      const messageId = info.messageId || `test-msg-${Date.now()}`;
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
    } catch (err: any) {
      await this.recordFailure(item, err);
      return false;
    }
  }

  private async recordFailure(item: any, err: any) {
    const nextAttempts = item.attempts + 1;
    const isExhausted = nextAttempts >= item.max_attempts;
    // Exponential backoff: 10s, 30s, 90s, 270s...
    const backoffSeconds = Math.pow(3, nextAttempts) * 10;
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

  private renderLuxuryEmail(payload: EmailOutboxPayload, item: any): string {
    const ref = payload.reference || payload.invoiceNumber || payload.receiptNumber || 'N/A';
    const rawType = (payload.type || payload.event || item.template || 'notification').toString().toLowerCase();
    const subAt = payload.submittedAt
      ? new Date(payload.submittedAt).toUTCString()
      : new Date().toUTCString();
    const sName = payload.senderName || payload.customerName || 'Client';
    const sEmail = payload.senderEmail || payload.customerEmail || item.recipient || '';
    const fullData = (payload.fullData && typeof payload.fullData === 'object') ? payload.fullData : {};
    const sPhone = payload.senderPhone || fullData.phone || fullData.bookerPhone || '';
    const webBaseUrl = process.env.WEB_BASE_URL || 'https://comfortchauffeur.com';

    // Determine badge label and header title
    let headerTitle = 'Operational Notification';
    let badgeLabel = 'DISPATCH NOTICE';

    if (rawType.includes('booking_acknowledgment') || rawType.includes('booking_customer')) {
      headerTitle = 'Booking Request Received';
      badgeLabel = 'CLIENT CONFIRMATION';
    } else if (rawType.includes('booking')) {
      headerTitle = 'New Booking Request';
      badgeLabel = 'DISPATCH NOTICE';
    } else if (rawType.includes('contact_acknowledgement') || rawType.includes('contact_ack')) {
      headerTitle = 'Thank You For Contacting Us';
      badgeLabel = 'ENQUIRY CONFIRMATION';
    } else if (rawType.includes('contact')) {
      headerTitle = 'New Client Website Enquiry';
      badgeLabel = 'CONCIERGE NOTICE';
    } else if (rawType.includes('acceptance_confirmation')) {
      headerTitle = 'Quotation Accepted';
      badgeLabel = 'CLIENT CONFIRMATION';
    } else if (rawType.includes('quote_issued')) {
      headerTitle = 'Quotation Prepared';
      badgeLabel = 'OFFICIAL QUOTATION';
    } else if (rawType.includes('quote_accepted')) {
      headerTitle = 'Quotation Accepted by Client';
      badgeLabel = 'BOOKING CONFIRMED';
    } else if (rawType.includes('claim_verification')) {
      headerTitle = 'Account Security Verification';
      badgeLabel = 'SECURITY VERIFICATION';
    } else if (rawType.includes('payment')) {
      headerTitle = 'Payment Confirmation Receipt';
      badgeLabel = 'FINANCIAL RECEIPT';
    }

    // Build Journey / Request detail rows
    let detailRows = '';
    const addDetailRow = (label: string, val: string | undefined | null, highlight = false) => {
      if (!val) return;
      detailRows += `
        <tr>
          <td style="padding: 10px 14px; border-bottom: 1px solid #232B32; color: #8E9BA6; font-size: 11px; font-weight: 600; text-transform: uppercase; letter-spacing: 1px; width: 35%;">${this.escapeHtml(label)}</td>
          <td style="padding: 10px 14px; border-bottom: 1px solid #232B32; color: ${highlight ? '#D7B65D' : '#FFFFFF'}; font-size: 13px; font-weight: ${highlight ? '700' : '500'};">${this.escapeHtml(val)}</td>
        </tr>
      `;
    };

    if (fullData.vehicleDisplayName) {
      addDetailRow('Vehicle', fullData.vehicleDisplayName, true);
    }
    if (fullData.serviceType) {
      addDetailRow('Service Type', fullData.serviceType.replace(/_/g, ' ').toUpperCase());
    }
    if (fullData.pickupAddress) {
      const pickupCombined = fullData.pickupDateTime
        ? `${fullData.pickupAddress} (${fullData.pickupDateTime})`
        : fullData.pickupAddress;
      addDetailRow('Pickup Location', pickupCombined);
    }
    if (fullData.dropoffAddress) {
      const dropoffCombined = fullData.requestedDropoffDateTime
        ? `${fullData.dropoffAddress} (${fullData.requestedDropoffDateTime})`
        : fullData.dropoffAddress;
      addDetailRow('Drop-off Location', dropoffCombined);
    }
    if (fullData.passengers !== undefined) {
      const capacityStr = `${fullData.passengers} Passenger(s) • ${fullData.largeSuitcases || 0} Large • ${fullData.cabinBags || 0} Cabin`;
      addDetailRow('Capacity', capacityStr);
    }
    if (fullData.hourlyHours) {
      addDetailRow('Duration', `${fullData.hourlyHours} Hours As Directed`);
    }
    if (fullData.airportDetails && typeof fullData.airportDetails === 'object') {
      const ap = fullData.airportDetails;
      if (ap.airport || ap.flightNumber) {
        addDetailRow('Flight Details', `${ap.airline || ''} ${ap.flightNumber || ''} (${ap.airport || ''} ${ap.terminal || ''})`.trim());
      }
      if (ap.meetAndGreetRequested && ap.signboardName) {
        addDetailRow('Meet & Greet', `Signboard: "${ap.signboardName}"`);
      }
    }
    if (fullData.totalFormatted) {
      addDetailRow('Quoted Total', `£${fullData.totalFormatted}`, true);
    }
    if (fullData.expiresAt) {
      addDetailRow('Valid Until', fullData.expiresAt);
    }
    if (fullData.amountPence) {
      addDetailRow('Amount Paid', `£${(fullData.amountPence / 100).toFixed(2)}`, true);
    }
    if (fullData.paymentStatus) {
      addDetailRow('Payment Status', fullData.paymentStatus.toUpperCase(), true);
    }

    // Verification Code Box
    let verificationBox = '';
    const token = fullData.token || payload.token;
    if (token) {
      verificationBox = `
        <div style="background: #0E1215; border: 1px dashed #D7B65D; border-radius: 6px; padding: 20px; text-align: center; margin: 24px 0;">
          <div style="font-size: 11px; letter-spacing: 2px; color: #8E9BA6; text-transform: uppercase; margin-bottom: 8px;">Your Verification Code</div>
          <div style="font-size: 34px; letter-spacing: 8px; color: #D7B65D; font-family: 'Courier New', Courier, monospace; font-weight: 700;">${this.escapeHtml(token)}</div>
          <div style="font-size: 11px; color: #8E9BA6; margin-top: 8px;">This code expires in 24 hours. For security, never share it with anyone.</div>
        </div>
      `;
    }

    // User Message / Note Body
    let messageBox = '';
    const bodyText = payload.rawContent || payload.message || '';
    if (bodyText) {
      messageBox = `
        <div style="margin: 22px 0;">
          <div style="font-size: 11px; font-weight: 700; letter-spacing: 1.5px; color: #D7B65D; text-transform: uppercase; margin-bottom: 8px;">Message / Summary</div>
          <div style="background: #182026; border-left: 3px solid #D7B65D; border-radius: 0 6px 6px 0; padding: 16px 18px; color: #E2E8F0; font-size: 13.5px; line-height: 1.65; white-space: pre-wrap; font-family: 'Mulish', -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif;">${this.escapeHtml(bodyText)}</div>
        </div>
      `;
    }

    // Structured Grid Box
    let detailsTable = '';
    if (detailRows) {
      detailsTable = `
        <div style="margin: 22px 0;">
          <div style="font-size: 11px; font-weight: 700; letter-spacing: 1.5px; color: #D7B65D; text-transform: uppercase; margin-bottom: 8px;">Journey & Request Details</div>
          <table role="presentation" style="width: 100%; border-collapse: collapse; background: #182026; border: 1px solid #232B32; border-radius: 6px; overflow: hidden;">
            <tbody>
              ${detailRows}
            </tbody>
          </table>
        </div>
      `;
    }

    // Client Details Card
    let clientCard = '';
    if (sName || sEmail || sPhone) {
      clientCard = `
        <table role="presentation" style="width: 100%; border-collapse: collapse; background: #182026; border: 1px solid #232B32; border-radius: 6px; margin: 16px 0;">
          <tr>
            <td style="padding: 12px 16px;">
              <div style="font-size: 10px; color: #8E9BA6; text-transform: uppercase; letter-spacing: 1.5px; margin-bottom: 4px;">Client Details</div>
              <div style="color: #FFFFFF; font-size: 14px; font-weight: 600;">${this.escapeHtml(sName)}</div>
              <div style="color: #8E9BA6; font-size: 12px; margin-top: 2px;">
                ${this.escapeHtml(sEmail)} ${sPhone ? `• ${this.escapeHtml(sPhone)}` : ''}
              </div>
            </td>
          </tr>
        </table>
      `;
    }

    return `
<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1.0">
  <title>Comfort Chauffeurs</title>
  <link rel="preconnect" href="https://fonts.googleapis.com">
  <link href="https://fonts.googleapis.com/css2?family=Mulish:wght@400;500;600;700&family=Taviraj:wght@400;500;600&display=swap" rel="stylesheet">
</head>
<body style="margin: 0; padding: 0; background-color: #0E1215; font-family: 'Mulish', -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, Helvetica, Arial, sans-serif; -webkit-font-smoothing: antialiased; color: #E2E8F0;">
  <table role="presentation" width="100%" cellspacing="0" cellpadding="0" border="0" style="background-color: #0E1215; padding: 32px 12px;">
    <tr>
      <td align="center">
        <!-- Main Card Container -->
        <table role="presentation" width="100%" cellspacing="0" cellpadding="0" border="0" style="max-width: 620px; background-color: #141A1F; border: 1px solid rgba(215, 182, 93, 0.35); border-radius: 8px; overflow: hidden; box-shadow: 0 10px 30px rgba(0, 0, 0, 0.6);">
          
          <!-- Top Accent Gold Line -->
          <tr>
            <td style="background-color: #D7B65D; height: 3px; font-size: 0; line-height: 0;">&nbsp;</td>
          </tr>

          <!-- Header Banner -->
          <tr>
            <td style="padding: 28px 32px 20px 32px; text-align: center; background-color: #11161B; border-bottom: 1px solid rgba(215, 182, 93, 0.2);">
              <div style="font-family: 'Taviraj', Georgia, 'Times New Roman', serif; font-size: 24px; font-weight: 500; color: #D7B65D; letter-spacing: 3px; text-transform: uppercase;">COMFORT CHAUFFEURS</div>
              <div style="font-size: 9.5px; color: #8E9BA6; letter-spacing: 2.5px; text-transform: uppercase; margin-top: 4px; font-weight: 600;">LONDON • MAYFAIR • CHAUFFEURED LUXURY</div>
            </td>
          </tr>

          <!-- Body Content Area -->
          <tr>
            <td style="padding: 32px;">
              
              <!-- Badge & Subject Header -->
              <div style="margin-bottom: 24px;">
                <div style="display: inline-block; background-color: rgba(215, 182, 93, 0.12); border: 1px solid rgba(215, 182, 93, 0.35); color: #D7B65D; font-size: 10px; font-weight: 700; letter-spacing: 1.5px; text-transform: uppercase; padding: 4px 10px; border-radius: 4px; margin-bottom: 12px;">
                  ${this.escapeHtml(badgeLabel)}
                </div>
                <h1 style="font-family: 'Taviraj', Georgia, serif; font-size: 22px; font-weight: 500; color: #FFFFFF; margin: 0 0 10px 0; line-height: 1.3;">
                  ${this.escapeHtml(headerTitle)}
                </h1>
                <div style="font-size: 12px; color: #8E9BA6;">
                  <span style="background: #182026; border: 1px solid #232B32; color: #D7B65D; font-family: 'Courier New', Courier, monospace; font-size: 12px; font-weight: 700; padding: 3px 8px; border-radius: 4px;">REF: ${this.escapeHtml(ref)}</span>
                  <span style="margin: 0 8px;">•</span>
                  <span>${this.escapeHtml(subAt)}</span>
                </div>
              </div>

              <!-- Client Card -->
              ${clientCard}

              <!-- Verification Code (if applicable) -->
              ${verificationBox}

              <!-- Message Callout -->
              ${messageBox}

              <!-- Details Table (if applicable) -->
              ${detailsTable}

              <!-- Call To Action Button -->
              <div style="text-align: center; margin: 32px 0 16px 0;">
                <a href="${webBaseUrl}" style="background-color: #D7B65D; color: #0E1215; font-family: 'Mulish', Arial, sans-serif; font-size: 12.5px; font-weight: 700; text-decoration: none; padding: 13px 32px; border-radius: 4px; display: inline-block; letter-spacing: 1.5px; text-transform: uppercase; box-shadow: 0 4px 12px rgba(215, 182, 93, 0.25);">
                  ACCESS COMFORT CHAUFFEURS
                </a>
              </div>

              <!-- Security / Operational Notice -->
              <div style="background-color: #0E1215; border-radius: 4px; padding: 12px 16px; margin-top: 24px; border: 1px solid #232B32;">
                <p style="margin: 0; font-size: 11.5px; color: #8E9BA6; line-height: 1.5;">
                  <strong style="color: #D7B65D;">Operational Note:</strong> For any immediate flight changes, pickup adjustments, or concierge inquiries, contact our 24/7 Operations Desk directly at <a href="mailto:info@comfortchauffeur.com" style="color: #D7B65D; text-decoration: none;">info@comfortchauffeur.com</a>.
                </p>
              </div>

            </td>
          </tr>

          <!-- Footer Area -->
          <tr>
            <td style="padding: 24px 32px; background-color: #11161B; border-top: 1px solid #232B32; text-align: center;">
              <div style="font-family: 'Taviraj', Georgia, serif; font-size: 14px; font-weight: 500; color: #D7B65D; letter-spacing: 1.5px; margin-bottom: 4px;">
                COMFORT CHAUFFEURS LONDON
              </div>
              <div style="font-size: 11px; color: #8E9BA6; margin-bottom: 6px;">
                Mayfair • London Heathrow • Central London • Private Aviation
              </div>
              <div style="font-size: 11px; color: #8E9BA6;">
                Email: <a href="mailto:info@comfortchauffeur.com" style="color: #D7B65D; text-decoration: none;">info@comfortchauffeur.com</a>
              </div>
              <div style="font-size: 10px; color: #4B5563; margin-top: 16px; line-height: 1.4; border-top: 1px solid #1C2329; padding-top: 12px;">
                All journeys operated under licensed Transport for London Private Hire Regulations.<br/>
                © Comfort Chauffeurs London. All rights reserved.
              </div>
            </td>
          </tr>

        </table>
      </td>
    </tr>
  </table>
</body>
</html>
    `;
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
    return plainText;
  }

  private buildQuotationPlainText(payload: EmailOutboxPayload, item: any): string {
    const fullData = (payload.fullData && typeof payload.fullData === 'object') ? payload.fullData : payload;
    const ref = payload.reference || fullData.publicReference || fullData.reference || 'N/A';
    const version = fullData.versionNumber || payload.versionNumber || 1;
    const clientName = fullData.customerName || payload.senderName || payload.customerName || 'Valued Client';
    const expiresAt = fullData.expiresAtFormatted || fullData.expiresAt || payload.expiresAt || '72 hours from issuance';
    const itinerary = fullData.itinerary || {};
    const lines = Array.isArray(fullData.lines) ? fullData.lines : [];
    const webBaseUrl = process.env.WEB_BASE_URL || 'https://comfortchauffeur.com';
    const reviewUrl = fullData.reviewUrl || payload.reviewUrl || `${webBaseUrl}/customer/quotes/${fullData.quoteId || payload.quoteId || ''}`;

    let text = `=======================================================\n`;
    text += `       COMFORT CHAUFFEURS LONDON — MAYFAIR            \n`;
    text += `             OFFICIAL BESPOKE QUOTATION               \n`;
    text += `=======================================================\n\n`;
    text += `Quote Reference: #${ref} (Version ${version})\n`;
    text += `Issued To: ${clientName}\n`;
    text += `Validity: Guaranteed until ${expiresAt}\n\n`;

    text += `--- 1. JOURNEY SPECIFICATION ---\n`;
    if (itinerary.vehicle) text += `Vehicle: ${itinerary.vehicle}\n`;
    if (itinerary.serviceType) text += `Service Type: ${itinerary.serviceType.replace(/_/g, ' ').toUpperCase()}\n`;
    if (itinerary.pickupAddress) text += `Pickup: ${itinerary.pickupAddress} (${itinerary.pickupAt || 'As Scheduled'})\n`;
    if (itinerary.dropoffAddress) text += `Drop-off: ${itinerary.dropoffAddress} (${itinerary.requestedDropoffAt || 'As Directed'})\n`;
    if (itinerary.passengers !== undefined) text += `Capacity: ${itinerary.passengers} Passengers • ${itinerary.largeSuitcases || 0} Large Bags • ${itinerary.cabinBags || 0} Cabin Bags\n`;
    if (itinerary.flightNumber) text += `Flight Details: ${itinerary.airline || ''} ${itinerary.flightNumber} (${itinerary.airport || ''} ${itinerary.terminal || ''})\n`;
    if (itinerary.signboardName) text += `Meet & Greet Signboard: "${itinerary.signboardName}"\n`;

    text += `\n--- 2. ITEMIZED PRICING BREAKDOWN ---\n`;
    for (const l of lines) {
      const q = l.quantity || 1;
      const totalStr = `£${((l.totalPricePence || 0) / 100).toFixed(2)}`;
      text += `• ${l.description || 'Chauffeur Service'} (Qty: ${q}) : ${totalStr}\n`;
    }

    const subtotal = fullData.subtotalPence !== undefined ? `£${(fullData.subtotalPence / 100).toFixed(2)}` : 'N/A';
    const vat = fullData.vatPence !== undefined ? `£${(fullData.vatPence / 100).toFixed(2)}` : 'N/A';
    const total = fullData.totalFormatted || (fullData.totalPence !== undefined ? `£${(fullData.totalPence / 100).toFixed(2)}` : 'N/A');

    text += `\nSubtotal: ${subtotal}\n`;
    text += `VAT (20%): ${vat}\n`;
    if (fullData.discountPence) text += `Discount: -£${(fullData.discountPence / 100).toFixed(2)}\n`;
    text += `TOTAL QUOTED AMOUNT: ${total} GBP (Inclusive of VAT, Congestion & ULEZ)\n\n`;

    text += `--- 3. SERVICE PRIVILEGES & INCLUSIONS ---\n`;
    const inclusions = Array.isArray(fullData.inclusions) && fullData.inclusions.length > 0
      ? fullData.inclusions
      : [
          'Professional TfL Licensed Executive Chauffeur in Dark Suit',
          'Live Flight Tracking & 60-Minute Complimentary Airport Wait Time',
          'Complimentary Chilled Bottled Mineral Water, On-board Wi-Fi & Device Chargers',
          'All London Congestion Charges & ULEZ fees covered'
        ];
    for (const inc of inclusions) {
      text += `[✓] ${inc}\n`;
    }

    text += `\n--- 4. REVIEW & ACCEPTANCE ---\n`;
    text += `To review your full quotation and confirm your booking reservation, please visit:\n`;
    text += `${reviewUrl}\n\n`;

    text += `Commercial terms: Invoicing, corporate account billing, or card payments accepted upon confirmation.\n`;
    text += `For immediate 24/7 assistance or schedule adjustments: info@comfortchauffeur.com\n\n`;
    text += `Comfort Chauffeurs London • Transport for London Private Hire Operator\n`;
    return text;
  }

  private renderQuotationEmail(payload: EmailOutboxPayload, item: any): string {
    const fullData = (payload.fullData && typeof payload.fullData === 'object') ? payload.fullData : payload;
    const ref = payload.reference || fullData.publicReference || fullData.reference || 'N/A';
    const version = fullData.versionNumber || payload.versionNumber || 1;
    const clientName = fullData.customerName || payload.senderName || payload.customerName || 'Valued Client';
    const clientEmail = fullData.customerEmail || payload.senderEmail || payload.customerEmail || item.recipient || '';
    const clientPhone = fullData.customerPhone || payload.senderPhone || '';
    const expiresAt = fullData.expiresAtFormatted || fullData.expiresAt || payload.expiresAt || '72 hours from issuance';
    const subAt = payload.submittedAt ? new Date(payload.submittedAt).toUTCString() : new Date().toUTCString();
    const webBaseUrl = process.env.WEB_BASE_URL || 'https://comfortchauffeur.com';
    const reviewUrl = fullData.reviewUrl || payload.reviewUrl || `${webBaseUrl}/customer/quotes/${fullData.quoteId || payload.quoteId || ''}`;
    const itinerary = fullData.itinerary || {};
    const lines = Array.isArray(fullData.lines) ? fullData.lines : [];

    // Financial numbers
    const subtotalPence = fullData.subtotalPence !== undefined ? fullData.subtotalPence : (fullData.subtotal ? Math.round(fullData.subtotal * 100) : 0);
    const vatPence = fullData.vatPence !== undefined ? fullData.vatPence : (fullData.vat ? Math.round(fullData.vat * 100) : 0);
    const discountPence = fullData.discountPence || 0;
    const totalPence = fullData.totalPence !== undefined ? fullData.totalPence : (fullData.total ? Math.round(fullData.total * 100) : subtotalPence + vatPence - discountPence);
    const totalFormatted = fullData.totalFormatted || `£${(totalPence / 100).toFixed(2)}`;

    // Build Line Items Rows
    let lineItemsHtml = '';
    if (lines.length > 0) {
      lineItemsHtml = lines.map((l: any, idx: number) => {
        const qty = l.quantity || 1;
        const unitFormatted = l.unitPricePence !== undefined ? `£${(l.unitPricePence / 100).toFixed(2)}` : (l.unitPrice ? `£${Number(l.unitPrice).toFixed(2)}` : '-');
        const totalLineFormatted = l.totalPricePence !== undefined ? `£${(l.totalPricePence / 100).toFixed(2)}` : (l.totalPrice ? `£${Number(l.totalPrice).toFixed(2)}` : unitFormatted);
        const bg = idx % 2 === 0 ? '#182026' : '#141A1F';
        return `
          <tr style="background-color: ${bg};">
            <td style="padding: 12px 14px; border-bottom: 1px solid #232B32; color: #FFFFFF; font-size: 13px; font-weight: 500;">
              ${this.escapeHtml(l.description || 'Chauffeur Service')}
            </td>
            <td style="padding: 12px 14px; border-bottom: 1px solid #232B32; color: #8E9BA6; font-size: 13px; text-align: center;">
              ${qty}
            </td>
            <td style="padding: 12px 14px; border-bottom: 1px solid #232B32; color: #8E9BA6; font-size: 13px; text-align: right;">
              ${unitFormatted}
            </td>
            <td style="padding: 12px 14px; border-bottom: 1px solid #232B32; color: #D7B65D; font-size: 13px; font-weight: 600; text-align: right;">
              ${totalLineFormatted}
            </td>
          </tr>
        `;
      }).join('');
    } else {
      lineItemsHtml = `
        <tr style="background-color: #182026;">
          <td colspan="3" style="padding: 12px 14px; border-bottom: 1px solid #232B32; color: #FFFFFF; font-size: 13px;">
            Bespoke Chauffeur Service (${this.escapeHtml(itinerary.vehicle || 'Executive Vehicle')})
          </td>
          <td style="padding: 12px 14px; border-bottom: 1px solid #232B32; color: #D7B65D; font-size: 13px; font-weight: 600; text-align: right;">
            ${totalFormatted}
          </td>
        </tr>
      `;
    }

    // Build Inclusions List
    const defaultInclusions = [
      'PCO-Licensed Executive Chauffeur in formal dark business suit',
      'Real-time flight tracking & 60 minutes complimentary airport wait time',
      'Complimentary chilled bottled mineral water, Wi-Fi & mobile device chargers',
      'London Congestion Charge & Ultra Low Emission Zone (ULEZ) surcharges included'
    ];
    const rawInclusions = Array.isArray(fullData.inclusions) && fullData.inclusions.length > 0 ? fullData.inclusions : defaultInclusions;
    const inclusionsHtml = rawInclusions.map((inc: string) => `
      <div style="display: flex; align-items: flex-start; margin-bottom: 8px;">
        <span style="color: #D7B65D; font-weight: bold; margin-right: 10px; font-size: 14px;">✓</span>
        <span style="color: #CBD5E1; font-size: 12.5px; line-height: 1.5;">${this.escapeHtml(inc)}</span>
      </div>
    `).join('');

    return `
<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1.0">
  <title>Comfort Chauffeurs — Official Quotation</title>
  <link rel="preconnect" href="https://fonts.googleapis.com">
  <link href="https://fonts.googleapis.com/css2?family=Mulish:wght@400;500;600;700&family=Taviraj:wght@400;500;600&display=swap" rel="stylesheet">
</head>
<body style="margin: 0; padding: 0; background-color: #0A0D0F; font-family: 'Mulish', -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, Helvetica, Arial, sans-serif; -webkit-font-smoothing: antialiased; color: #E2E8F0;">
  <table role="presentation" width="100%" cellspacing="0" cellpadding="0" border="0" style="background-color: #0A0D0F; padding: 36px 12px;">
    <tr>
      <td align="center">
        <!-- Main Card Container -->
        <table role="presentation" width="100%" cellspacing="0" cellpadding="0" border="0" style="max-width: 640px; background-color: #12171B; border: 1px solid rgba(215, 182, 93, 0.4); border-radius: 8px; overflow: hidden; box-shadow: 0 16px 40px rgba(0, 0, 0, 0.75);">
          
          <!-- Top Accent Gold Line -->
          <tr>
            <td style="background: linear-gradient(90deg, #B38E36 0%, #E8CA7A 50%, #B38E36 100%); height: 3px; font-size: 0; line-height: 0;">&nbsp;</td>
          </tr>

          <!-- Header Brand Masthead -->
          <tr>
            <td style="padding: 30px 32px 22px 32px; text-align: center; background-color: #0E1215; border-bottom: 1px solid rgba(215, 182, 93, 0.25);">
              <div style="font-family: 'Taviraj', Georgia, 'Times New Roman', serif; font-size: 25px; font-weight: 500; color: #D7B65D; letter-spacing: 3.5px; text-transform: uppercase;">COMFORT CHAUFFEURS</div>
              <div style="font-size: 9.5px; color: #8E9BA6; letter-spacing: 2.5px; text-transform: uppercase; margin-top: 5px; font-weight: 600;">LONDON • MAYFAIR • CHAUFFEURED LUXURY</div>
            </td>
          </tr>

          <!-- Body Content Area -->
          <tr>
            <td style="padding: 32px;">
              
              <!-- Badge & Subject Header -->
              <div style="margin-bottom: 24px;">
                <div style="display: inline-block; background-color: rgba(215, 182, 93, 0.12); border: 1px solid rgba(215, 182, 93, 0.4); color: #D7B65D; font-size: 10px; font-weight: 700; letter-spacing: 1.5px; text-transform: uppercase; padding: 5px 12px; border-radius: 4px; margin-bottom: 12px;">
                  OFFICIAL BESPOKE QUOTATION • VER ${version}
                </div>
                <h1 style="font-family: 'Taviraj', Georgia, serif; font-size: 24px; font-weight: 500; color: #FFFFFF; margin: 0 0 10px 0; line-height: 1.3;">
                  Your Chauffeur Service Quotation
                </h1>
                <div style="font-size: 12px; color: #8E9BA6;">
                  <span style="background: #182026; border: 1px solid #232B32; color: #D7B65D; font-family: 'Courier New', Courier, monospace; font-size: 12px; font-weight: 700; padding: 3px 8px; border-radius: 4px;">REF: ${this.escapeHtml(ref)}</span>
                  <span style="margin: 0 8px;">•</span>
                  <span>Issued: ${this.escapeHtml(subAt)}</span>
                </div>
              </div>

              <!-- Expiry Alert Banner -->
              <div style="background: rgba(215, 182, 93, 0.08); border: 1px solid rgba(215, 182, 93, 0.3); border-radius: 6px; padding: 12px 16px; margin-bottom: 24px; display: flex; align-items: center;">
                <div style="font-size: 12px; color: #E2E8F0; line-height: 1.5;">
                  <strong style="color: #D7B65D;">Validity Guarantee:</strong> This bespoke quotation is reserved for you and guaranteed until <strong style="color: #FFFFFF;">${this.escapeHtml(expiresAt)}</strong>.
                </div>
              </div>

              <!-- Client Greeting -->
              <div style="margin-bottom: 22px; color: #CBD5E1; font-size: 13.5px; line-height: 1.65;">
                Dear <strong style="color: #FFFFFF;">${this.escapeHtml(clientName)}</strong>,<br/><br/>
                Thank you for selecting Comfort Chauffeurs London. We have prepared an exclusive quotation tailored precisely to your schedule. Please review your itinerary, bespoke vehicle selection, and itemized commercial details below.
              </div>

              <!-- 1. Journey Specification Card -->
              <div style="margin: 26px 0;">
                <div style="font-size: 11px; font-weight: 700; letter-spacing: 1.5px; color: #D7B65D; text-transform: uppercase; margin-bottom: 8px;">
                  1. Journey Specification
                </div>
                <table role="presentation" style="width: 100%; border-collapse: collapse; background: #182026; border: 1px solid #232B32; border-radius: 6px; overflow: hidden;">
                  <tbody>
                    <tr>
                      <td style="padding: 11px 14px; border-bottom: 1px solid #232B32; color: #8E9BA6; font-size: 11px; font-weight: 600; text-transform: uppercase; letter-spacing: 1px; width: 32%;">Vehicle</td>
                      <td style="padding: 11px 14px; border-bottom: 1px solid #232B32; color: #D7B65D; font-size: 13.5px; font-weight: 700;">
                        ${this.escapeHtml(itinerary.vehicle || fullData.vehicleDisplayName || 'Executive Chauffeur Vehicle')}
                      </td>
                    </tr>
                    <tr>
                      <td style="padding: 11px 14px; border-bottom: 1px solid #232B32; color: #8E9BA6; font-size: 11px; font-weight: 600; text-transform: uppercase; letter-spacing: 1px;">Service Type</td>
                      <td style="padding: 11px 14px; border-bottom: 1px solid #232B32; color: #FFFFFF; font-size: 13px; font-weight: 600;">
                        ${this.escapeHtml((itinerary.serviceType || fullData.serviceType || 'Executive Transfer').replace(/_/g, ' ').toUpperCase())}
                      </td>
                    </tr>
                    ${itinerary.pickupAddress ? `
                    <tr>
                      <td style="padding: 11px 14px; border-bottom: 1px solid #232B32; color: #8E9BA6; font-size: 11px; font-weight: 600; text-transform: uppercase; letter-spacing: 1px;">Pickup Location</td>
                      <td style="padding: 11px 14px; border-bottom: 1px solid #232B32; color: #FFFFFF; font-size: 13px;">
                        ${this.escapeHtml(itinerary.pickupAddress)}
                        ${itinerary.pickupAt ? `<div style="color: #D7B65D; font-size: 11.5px; font-weight: 600; margin-top: 3px;">Date & Time: ${this.escapeHtml(itinerary.pickupAt)}</div>` : ''}
                      </td>
                    </tr>` : ''}
                    ${itinerary.dropoffAddress ? `
                    <tr>
                      <td style="padding: 11px 14px; border-bottom: 1px solid #232B32; color: #8E9BA6; font-size: 11px; font-weight: 600; text-transform: uppercase; letter-spacing: 1px;">Drop-off Location</td>
                      <td style="padding: 11px 14px; border-bottom: 1px solid #232B32; color: #FFFFFF; font-size: 13px;">
                        ${this.escapeHtml(itinerary.dropoffAddress)}
                        ${itinerary.requestedDropoffAt ? `<div style="color: #8E9BA6; font-size: 11.5px; margin-top: 3px;">Target Arrival: ${this.escapeHtml(itinerary.requestedDropoffAt)}</div>` : ''}
                      </td>
                    </tr>` : ''}
                    ${itinerary.passengers !== undefined ? `
                    <tr>
                      <td style="padding: 11px 14px; border-bottom: 1px solid #232B32; color: #8E9BA6; font-size: 11px; font-weight: 600; text-transform: uppercase; letter-spacing: 1px;">Capacity</td>
                      <td style="padding: 11px 14px; border-bottom: 1px solid #232B32; color: #FFFFFF; font-size: 13px;">
                        ${itinerary.passengers} Passenger(s) • ${itinerary.largeSuitcases || 0} Large Luggage • ${itinerary.cabinBags || 0} Cabin Bags
                      </td>
                    </tr>` : ''}
                    ${(itinerary.flightNumber || itinerary.airport) ? `
                    <tr>
                      <td style="padding: 11px 14px; border-bottom: 1px solid #232B32; color: #8E9BA6; font-size: 11px; font-weight: 600; text-transform: uppercase; letter-spacing: 1px;">Flight Details</td>
                      <td style="padding: 11px 14px; border-bottom: 1px solid #232B32; color: #FFFFFF; font-size: 13px;">
                        ${this.escapeHtml(itinerary.airline || '')} ${this.escapeHtml(itinerary.flightNumber || '')} (${this.escapeHtml(itinerary.airport || '')} ${this.escapeHtml(itinerary.terminal || '')})
                        ${itinerary.signboardName ? `<div style="color: #D7B65D; font-size: 11.5px; margin-top: 2px;">Signboard: "${this.escapeHtml(itinerary.signboardName)}"</div>` : ''}
                      </td>
                    </tr>` : ''}
                  </tbody>
                </table>
              </div>

              <!-- 2. Itemized Quotation Breakdown Table -->
              <div style="margin: 26px 0;">
                <div style="font-size: 11px; font-weight: 700; letter-spacing: 1.5px; color: #D7B65D; text-transform: uppercase; margin-bottom: 8px;">
                  2. Itemized Commercial Breakdown
                </div>
                <table role="presentation" style="width: 100%; border-collapse: collapse; background: #141A1F; border: 1px solid #232B32; border-radius: 6px; overflow: hidden;">
                  <thead>
                    <tr style="background-color: #0E1215; border-bottom: 2px solid #232B32;">
                      <th style="padding: 11px 14px; color: #8E9BA6; font-size: 11px; font-weight: 700; text-transform: uppercase; letter-spacing: 1px; text-align: left;">Description</th>
                      <th style="padding: 11px 14px; color: #8E9BA6; font-size: 11px; font-weight: 700; text-transform: uppercase; letter-spacing: 1px; text-align: center; width: 12%;">Qty</th>
                      <th style="padding: 11px 14px; color: #8E9BA6; font-size: 11px; font-weight: 700; text-transform: uppercase; letter-spacing: 1px; text-align: right; width: 20%;">Rate</th>
                      <th style="padding: 11px 14px; color: #8E9BA6; font-size: 11px; font-weight: 700; text-transform: uppercase; letter-spacing: 1px; text-align: right; width: 22%;">Amount</th>
                    </tr>
                  </thead>
                  <tbody>
                    ${lineItemsHtml}
                    <!-- Subtotals -->
                    <tr style="background-color: #12171B; border-top: 1px solid #232B32;">
                      <td colspan="3" style="padding: 9px 14px; color: #8E9BA6; font-size: 12px; text-align: right; text-transform: uppercase; letter-spacing: 1px;">Subtotal</td>
                      <td style="padding: 9px 14px; color: #FFFFFF; font-size: 13px; font-weight: 600; text-align: right;">£${(subtotalPence / 100).toFixed(2)}</td>
                    </tr>
                    <tr style="background-color: #12171B;">
                      <td colspan="3" style="padding: 7px 14px; color: #8E9BA6; font-size: 12px; text-align: right; text-transform: uppercase; letter-spacing: 1px;">VAT (20%)</td>
                      <td style="padding: 7px 14px; color: #FFFFFF; font-size: 13px; font-weight: 600; text-align: right;">£${(vatPence / 100).toFixed(2)}</td>
                    </tr>
                    ${discountPence > 0 ? `
                    <tr style="background-color: #12171B;">
                      <td colspan="3" style="padding: 7px 14px; color: #4ADE80; font-size: 12px; text-align: right; text-transform: uppercase; letter-spacing: 1px;">Special Discount</td>
                      <td style="padding: 7px 14px; color: #4ADE80; font-size: 13px; font-weight: 600; text-align: right;">-£${(discountPence / 100).toFixed(2)}</td>
                    </tr>` : ''}
                    <tr style="background-color: rgba(215, 182, 93, 0.1); border-top: 1.5px solid #D7B65D;">
                      <td colspan="3" style="padding: 14px; color: #D7B65D; font-size: 13.5px; font-weight: 700; text-align: right; text-transform: uppercase; letter-spacing: 1.5px;">
                        Total Quoted Price (GBP)
                      </td>
                      <td style="padding: 14px; color: #D7B65D; font-size: 18px; font-weight: 700; text-align: right;">
                        ${totalFormatted}
                      </td>
                    </tr>
                  </tbody>
                </table>
                <div style="font-size: 11px; color: #8E9BA6; margin-top: 8px; text-align: right;">
                  Inclusive of 20% UK VAT, London Congestion Charge, and ULEZ.
                </div>
              </div>

              <!-- 3. Inclusions Card -->
              <div style="margin: 26px 0; background: #182026; border: 1px solid #232B32; border-radius: 6px; padding: 18px 20px;">
                <div style="font-size: 11px; font-weight: 700; letter-spacing: 1.5px; color: #D7B65D; text-transform: uppercase; margin-bottom: 12px;">
                  3. Executive Service Privileges & Inclusions
                </div>
                ${inclusionsHtml}
              </div>

              <!-- Call To Action Button -->
              <div style="text-align: center; margin: 34px 0 20px 0;">
                <a href="${this.escapeHtml(reviewUrl)}" style="background: linear-gradient(135deg, #E8CA7A 0%, #D7B65D 50%, #B38E36 100%); color: #0E1215; font-family: 'Mulish', Arial, sans-serif; font-size: 13.5px; font-weight: 700; text-decoration: none; padding: 15px 38px; border-radius: 4px; display: inline-block; letter-spacing: 1.5px; text-transform: uppercase; box-shadow: 0 6px 20px rgba(215, 182, 93, 0.35);">
                  REVIEW & ACCEPT QUOTATION
                </a>
                <div style="font-size: 11.5px; color: #8E9BA6; margin-top: 12px;">
                  Confirm reservation instantly online. Commercial invoice, bank transfer, and card payment available.
                </div>
              </div>

              <!-- Operational Assistance Notice -->
              <div style="background-color: #0E1215; border-radius: 4px; padding: 14px 18px; margin-top: 26px; border: 1px solid #232B32;">
                <p style="margin: 0; font-size: 11.5px; color: #8E9BA6; line-height: 1.6;">
                  <strong style="color: #D7B65D;">Concierge & Dispatch:</strong> Need to adjust timings, request multiple vehicles, or discuss bespoke requirements? Our 24/7 Operations Desk is available directly at <a href="mailto:info@comfortchauffeur.com" style="color: #D7B65D; text-decoration: none; font-weight: 600;">info@comfortchauffeur.com</a>.
                </p>
              </div>

            </td>
          </tr>

          <!-- Footer Area -->
          <tr>
            <td style="padding: 24px 32px; background-color: #0E1215; border-top: 1px solid #232B32; text-align: center;">
              <div style="font-family: 'Taviraj', Georgia, serif; font-size: 14px; font-weight: 500; color: #D7B65D; letter-spacing: 1.5px; margin-bottom: 4px;">
                COMFORT CHAUFFEURS LONDON
              </div>
              <div style="font-size: 11px; color: #8E9BA6; margin-bottom: 6px;">
                Mayfair • London Heathrow • Farnborough • Biggin Hill • Northolt
              </div>
              <div style="font-size: 11px; color: #8E9BA6;">
                Email: <a href="mailto:info@comfortchauffeur.com" style="color: #D7B65D; text-decoration: none;">info@comfortchauffeur.com</a>
              </div>
              <div style="font-size: 10px; color: #4B5563; margin-top: 16px; line-height: 1.4; border-top: 1px solid #1C2329; padding-top: 12px;">
                Licensed Private Hire Operator under Transport for London (TfL) Regulations.<br/>
                © Comfort Chauffeurs London. All rights reserved.
              </div>
            </td>
          </tr>

        </table>
      </td>
    </tr>
  </table>
</body>
</html>
    `;
  }
}

