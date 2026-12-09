import { Injectable, Logger, OnModuleDestroy, OnModuleInit } from '@nestjs/common';
import { DatabaseService } from '../database/database.service';
import { CaptureAdapter, Channel, MessagingAdapter, OffAdapter, TwilioAdapter } from './messaging.adapter';

const DISPATCH_PHONE = process.env.DISPATCH_PHONE || '+44 20 3617 1118';
const MAX_ATTEMPTS = 3;

/** Turns a number as a customer typed it into international form (+447700900123), or null when it cannot be a real number. */
export function toInternational(raw: string | null | undefined): string | null {
  let p = String(raw || '').replace(/[\s()-]/g, '');
  if (p.startsWith('00')) p = `+${p.slice(2)}`;
  else if (p.startsWith('0')) p = `+44${p.slice(1)}`; // a UK national number
  if (p.startsWith('+440')) p = `+44${p.slice(4)}`; // "+44 (0) 7700...": the 0 is not dialled from abroad
  return /^\+[1-9]\d{7,14}$/.test(p) ? p : null;
}

const londonTime = (d: Date | string) => new Date(d).toLocaleString('en-GB', { timeZone: 'Europe/London', weekday: 'short', day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' });
const londonClock = (d: Date | string) => new Date(d).toLocaleTimeString('en-GB', { timeZone: 'Europe/London', hour: '2-digit', minute: '2-digit' });
const shortAddress = (a: string | null) => String(a || '').split(',').slice(0, 2).join(',').trim().slice(0, 60);

/**
 * Text and WhatsApp updates to the customer about their booking: booking confirmed, chauffeur assigned, pickup reminder.
 *  - Each event is sent once per channel (the event key), however many times it is triggered.
 *  - Texts go out unless the customer declined at booking; WhatsApp only if they asked for it.
 *  - Never throws and never delays the booking action that caused it. Failures are kept in message_outbox and retried.
 *  - Provider: Twilio when TWILIO_ACCOUNT_SID and TWILIO_AUTH_TOKEN are set. Otherwise messages are only recorded ("captured")
 *    outside production, and skipped in production. MESSAGING_SWEEPER=false stops the background checks (tests).
 */
@Injectable()
export class MessagingService implements OnModuleInit, OnModuleDestroy {
  private readonly logger = new Logger(MessagingService.name);
  private timer: NodeJS.Timeout | null = null;
  private running = false;
  readonly adapter: MessagingAdapter;

  constructor(private readonly db: DatabaseService) {
    this.adapter = TwilioAdapter.fromEnv() || (process.env.NODE_ENV === 'production' ? new OffAdapter() : new CaptureAdapter());
  }

  /** For the health check: twilio, capture or off. */
  get mode() { return this.adapter.provider; }

  onModuleInit() {
    if (process.env.MESSAGING_SWEEPER === 'false') return;
    this.timer = setInterval(() => { void this.sweep(); }, 60_000);
    this.timer.unref();
  }

  onModuleDestroy() {
    if (this.timer) clearInterval(this.timer);
  }

  /** One pass of the background work: confirmations not yet sent, pickup reminders now due, failed messages to retry. */
  async sweep(): Promise<{ confirmed: number; reminders: number; retried: number }> {
    if (this.running) return { confirmed: 0, reminders: 0, retried: 0 };
    this.running = true;
    try {
      const confirmed = await this.sendConfirmations();
      const reminders = await this.sendReminders();
      const retried = await this.retryFailed();
      return { confirmed, reminders, retried };
    } catch (e: any) {
      this.logger.warn(`Messaging sweep failed: ${e?.message || e}`);
      return { confirmed: 0, reminders: 0, retried: 0 };
    } finally {
      this.running = false;
    }
  }

  /**
   * Bookings that became confirmed recently and have not been told yet. Done as a check rather than a call from each place that
   * confirms (payment, quote acceptance, event itinerary, cash), so it can never fire before the confirmation is saved.
   */
  private async sendConfirmations(): Promise<number> {
    const rows = (await this.db.query(
      `SELECT b.id, b.public_reference,
              (SELECT j.pickup_at FROM booking_jobs j WHERE j.booking_id = b.id AND NOT j.is_cancelled ORDER BY j.pickup_at LIMIT 1) AS pickup_at,
              (SELECT j.pickup_address FROM booking_jobs j WHERE j.booking_id = b.id AND NOT j.is_cancelled ORDER BY j.pickup_at LIMIT 1) AS pickup_address
       FROM bookings b
       WHERE b.status = 'confirmed' AND b.updated_at > NOW() - INTERVAL '2 hours'
         AND NOT EXISTS (SELECT 1 FROM message_outbox m WHERE m.booking_id = b.id AND m.kind = 'confirmed')
       ORDER BY b.updated_at LIMIT 50`
    )).rows;
    for (const b of rows) {
      const when = b.pickup_at ? ` Pickup ${londonTime(b.pickup_at)}${b.pickup_address ? ` from ${shortAddress(b.pickup_address)}` : ''}.` : '';
      await this.enqueue(b.id, 'confirmed', `confirmed-${b.id}`, `Comfort Chauffeurs: your booking ${b.public_reference} is confirmed.${when} Questions? Call ${DISPATCH_PHONE}.`);
    }
    return rows.length;
  }

  /** A pickup in the next one to three hours that has not had its reminder. */
  private async sendReminders(): Promise<number> {
    const rows = (await this.db.query(
      `SELECT j.id, j.pickup_at, j.pickup_address, b.id AS booking_id, b.public_reference,
              c.full_name AS chauffeur_name, pv.colour, pv.make, pv.model, pv.registration_plate
       FROM booking_jobs j
       JOIN bookings b ON b.id = j.booking_id
       LEFT JOIN chauffeurs c ON c.id = j.assigned_chauffeur_id
       LEFT JOIN physical_vehicles pv ON pv.id = j.assigned_vehicle_id
       WHERE NOT j.is_cancelled AND b.status = 'confirmed'
         AND j.service_status NOT IN ('completed', 'cancelled', 'no_show')
         AND j.pickup_at > NOW() + INTERVAL '60 minutes' AND j.pickup_at <= NOW() + INTERVAL '3 hours'
         AND NOT EXISTS (SELECT 1 FROM message_outbox m WHERE m.event_key LIKE 'reminder-' || j.id::text || '-%')
       ORDER BY j.pickup_at LIMIT 50`
    )).rows;
    for (const j of rows) {
      const first = String(j.chauffeur_name || '').trim().split(/\s+/)[0];
      const car = [j.colour, j.make, j.model].filter(Boolean).join(' ') + (j.registration_plate ? ` (${j.registration_plate})` : '');
      const who = first ? ` ${first} will drive you${car ? ` in ${car}` : ''}.` : '';
      await this.enqueue(j.booking_id, 'reminder', `reminder-${j.id}`, `Comfort Chauffeurs reminder: your pickup is at ${londonClock(j.pickup_at)} today from ${shortAddress(j.pickup_address)}.${who} Booking ${j.public_reference}. Call ${DISPATCH_PHONE} if anything changes.`);
    }
    return rows.length;
  }

  /** Called when a chauffeur and vehicle are assigned to a journey (or changed). `pair` identifies the chauffeur and vehicle so a change is told again. */
  async chauffeurAssigned(a: { bookingId: string; reference: string; pair: string; changed: boolean; chauffeurFirstName: string; vehicle: string; pickupAt: Date | string | null }): Promise<void> {
    try {
      const when = a.pickupAt ? ` for ${londonTime(a.pickupAt)}` : '';
      const text = a.changed
        ? `Comfort Chauffeurs: your chauffeur for ${a.reference}${when} has changed. ${a.chauffeurFirstName} will now drive you${a.vehicle ? ` in ${a.vehicle}` : ''}.`
        : `Comfort Chauffeurs: ${a.chauffeurFirstName} will be your chauffeur for ${a.reference}${when}${a.vehicle ? `, in ${a.vehicle}` : ''}. Call ${DISPATCH_PHONE} if you need us.`;
      await this.enqueue(a.bookingId, 'chauffeur', `chauffeur-${a.bookingId}-${a.pair}`, text);
    } catch (e: any) {
      this.logger.warn(`chauffeurAssigned message failed: ${e?.message || e}`);
    }
  }

  /**
   * Records the message for each channel the customer agreed to and tries to send it. keyBase makes it once-only:
   * the key is `${keyBase}-${channel}`, and a second call with the same key does nothing. Never throws.
   */
  async enqueue(bookingId: string, kind: string, keyBase: string, text: string): Promise<void> {
    try {
      const b = (await this.db.query(`SELECT booker_phone, sms_updates, whatsapp_updates FROM bookings WHERE id = $1`, [bookingId])).rows[0];
      if (!b) return;
      const channels: Channel[] = [];
      if (b.sms_updates !== false) channels.push('sms');
      if (b.whatsapp_updates === true) channels.push('whatsapp');
      const to = toInternational(b.booker_phone);

      if (channels.length === 0 || !to) {
        // Nothing to send, but record it so the same booking is not looked at again every minute.
        await this.record(bookingId, kind, `${keyBase}-sms`, 'sms', String(b.booker_phone || '-').slice(0, 40), text, 'skipped', channels.length === 0 ? 'The customer declined updates.' : 'No usable mobile number.');
        return;
      }
      for (const channel of channels) {
        const id = await this.record(bookingId, kind, `${keyBase}-${channel}`, channel, to, text.slice(0, 600), 'pending', null);
        if (id) await this.deliver(id, channel, to, text.slice(0, 600));
      }
    } catch (e: any) {
      this.logger.warn(`Could not queue a ${kind} message: ${e?.message || e}`);
    }
  }

  /** Inserts one outbox row; returns its id, or null if that event was already recorded. */
  private async record(bookingId: string, kind: string, key: string, channel: Channel, to: string, body: string, status: string, error: string | null): Promise<string | null> {
    const r = await this.db.query(
      `INSERT INTO message_outbox (event_key, booking_id, channel, kind, recipient, body, status, error) VALUES ($1,$2,$3,$4,$5,$6,$7,$8)
       ON CONFLICT (event_key) DO NOTHING RETURNING id`,
      [key.slice(0, 120), bookingId, channel, kind, to, body, status, error]
    );
    return r.rows[0]?.id || null;
  }

  private async deliver(id: string, channel: Channel, to: string, body: string): Promise<void> {
    if (!this.adapter.supports(channel)) {
      await this.db.query(`UPDATE message_outbox SET status = 'skipped', error = $2, updated_at = NOW() WHERE id = $1`, [id, this.adapter.provider === 'off' ? 'Messaging is not configured.' : `No ${channel} sender is configured.`]);
      return;
    }
    const r = await this.adapter.send(channel, to, body);
    if (r.ok) {
      await this.db.query(
        `UPDATE message_outbox SET status = $2, provider_message_id = $3, attempts = attempts + 1, sent_at = NOW(), error = NULL, updated_at = NOW() WHERE id = $1`,
        [id, this.adapter.provider === 'capture' ? 'captured' : 'sent', r.providerMessageId || null]
      );
    } else {
      this.logger.warn(`${channel} message failed: ${r.error}`);
      // A permanent failure (bad number, opted out) is not retried: it is marked as having used all its attempts.
      await this.db.query(
        `UPDATE message_outbox SET status = 'failed', attempts = CASE WHEN $3::boolean THEN $4::int ELSE attempts + 1 END, error = $2, updated_at = NOW() WHERE id = $1`,
        [id, r.error || 'failed', !!r.permanent, MAX_ATTEMPTS]
      );
    }
  }

  /** Tries again for messages that failed for a reason that may pass (network, rate limit): up to three attempts in six hours. */
  private async retryFailed(): Promise<number> {
    const rows = (await this.db.query(
      `SELECT id, channel, recipient, body FROM message_outbox
       WHERE status = 'failed' AND attempts < $1 AND created_at > NOW() - INTERVAL '6 hours' AND updated_at < NOW() - INTERVAL '2 minutes'
       ORDER BY created_at LIMIT 25`, [MAX_ATTEMPTS]
    )).rows;
    for (const m of rows) await this.deliver(m.id, m.channel, m.recipient, m.body);
    return rows.length;
  }
}
