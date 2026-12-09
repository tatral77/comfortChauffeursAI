/**
 * The text and WhatsApp provider behind customer updates. Twilio sends both; "capture" only records the message (development
 * and tests, never in production); "off" sends nothing. Which one runs is decided from the environment (see MessagingService).
 * Credentials: TWILIO_ACCOUNT_SID, TWILIO_AUTH_TOKEN, and for texts TWILIO_SMS_FROM (a number or sender name) or
 * TWILIO_MESSAGING_SERVICE_SID, and for WhatsApp TWILIO_WHATSAPP_FROM (for example whatsapp:+14155238886 for the Twilio sandbox).
 */
export type Channel = 'sms' | 'whatsapp';

export interface SendResult { ok: boolean; providerMessageId?: string; error?: string; permanent?: boolean }

export abstract class MessagingAdapter {
  abstract readonly provider: 'twilio' | 'capture' | 'off';
  /** True when this provider can send on the channel (its sender is configured). */
  abstract supports(channel: Channel): boolean;
  /** `to` is an international number such as +447700900123. */
  abstract send(channel: Channel, to: string, body: string): Promise<SendResult>;
}

export class TwilioAdapter extends MessagingAdapter {
  readonly provider = 'twilio' as const;
  constructor(private readonly sid: string, private readonly token: string, private readonly smsFrom: string | undefined, private readonly messagingServiceSid: string | undefined, private readonly whatsappFrom: string | undefined) {
    super();
  }

  static fromEnv(): TwilioAdapter | null {
    const sid = process.env.TWILIO_ACCOUNT_SID || '';
    const token = process.env.TWILIO_AUTH_TOKEN || '';
    if (!/^AC[0-9a-f]{32}$/i.test(sid) || !token) return null;
    return new TwilioAdapter(sid, token, process.env.TWILIO_SMS_FROM || undefined, process.env.TWILIO_MESSAGING_SERVICE_SID || undefined, process.env.TWILIO_WHATSAPP_FROM || undefined);
  }

  supports(channel: Channel): boolean {
    return channel === 'sms' ? !!(this.smsFrom || this.messagingServiceSid) : !!this.whatsappFrom;
  }

  async send(channel: Channel, to: string, body: string): Promise<SendResult> {
    const form = new URLSearchParams();
    if (channel === 'whatsapp') {
      form.set('To', `whatsapp:${to}`);
      form.set('From', this.whatsappFrom!.startsWith('whatsapp:') ? this.whatsappFrom! : `whatsapp:${this.whatsappFrom}`);
    } else {
      form.set('To', to);
      if (this.messagingServiceSid) form.set('MessagingServiceSid', this.messagingServiceSid);
      else form.set('From', this.smsFrom!);
    }
    form.set('Body', body);
    try {
      const res = await fetch(`https://api.twilio.com/2010-04-01/Accounts/${this.sid}/Messages.json`, {
        method: 'POST',
        headers: { Authorization: `Basic ${Buffer.from(`${this.sid}:${this.token}`).toString('base64')}`, 'Content-Type': 'application/x-www-form-urlencoded' },
        body: form,
        signal: AbortSignal.timeout(15_000)
      });
      const json: any = await res.json().catch(() => ({}));
      if (res.ok && json.sid) return { ok: true, providerMessageId: String(json.sid) };
      // 4xx other than rate limiting means retrying the same message will not help (bad number, opted out, unregistered sender).
      return { ok: false, error: `Twilio ${res.status}${json.code ? ` (${json.code})` : ''}: ${json.message || 'rejected'}`.slice(0, 300), permanent: res.status >= 400 && res.status < 500 && res.status !== 429 };
    } catch (e: any) {
      return { ok: false, error: `Twilio request failed: ${e?.message || e}`.slice(0, 300) };
    }
  }
}

/** Records the message and sends nothing. */
export class CaptureAdapter extends MessagingAdapter {
  readonly provider = 'capture' as const;
  supports() { return true; }
  async send(): Promise<SendResult> { return { ok: true, providerMessageId: 'captured' }; }
}

export class OffAdapter extends MessagingAdapter {
  readonly provider = 'off' as const;
  supports() { return false; }
  async send(): Promise<SendResult> { return { ok: false, error: 'Messaging is not configured.', permanent: true }; }
}
