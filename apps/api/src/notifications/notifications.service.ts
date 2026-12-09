import { Injectable, Logger } from '@nestjs/common';
import { createHash } from 'crypto';
import { DatabaseService } from '../database/database.service';
import { PushService } from './push.service';
import { MessagingService } from '../messaging/messaging.service';

export interface CreateNotificationDto {
  userId: string;
  title: string;
  body: string;
  category?: 'message' | 'booking_update' | 'quote' | 'dispatch' | 'alert' | string;
  reference?: string;
  data?: Record<string, any>;
  /** Screen to open when the push notification is tapped, e.g. "/(admin)/booking/<id>". */
  route?: string;
}

/** The tab a notification belongs to in the staff bell: messages, expiry reminders, partner (work with us) items, bookings, or other. */
export function notificationGroup(n: { category?: string; title?: string; body?: string; data?: any }): 'messages' | 'expiry' | 'partners' | 'bookings' | 'other' {
  const route = String(n.data?.route || '');
  const text = `${n.title || ''} ${n.body || ''}`;
  if (n.category === 'chat' || n.category === 'message') return 'messages';
  if (/expir/i.test(text)) return 'expiry';
  if (/partners|marketplace|supplier|opportunit/i.test(route) || /partner application|partner vehicle|compliance document|work with us|supplier|opportunit/i.test(text)) return 'partners';
  if (/\/booking\/|\/bookings|enquir|dispatch/i.test(route) || ['booking_update', 'quote', 'dispatch'].includes(String(n.category))) return 'bookings';
  return 'other';
}

@Injectable()
export class NotificationsService {
  private readonly logger = new Logger(NotificationsService.name);

  constructor(
    private readonly db: DatabaseService,
    private readonly push: PushService,
    private readonly messaging: MessagingService
  ) {}

  async getUserNotifications(userId: string, limit = 50) {
    const res = await this.db.query(
      `SELECT id, user_id, title, body, category, reference, data, is_read, read_at, created_at
       FROM user_notifications
       WHERE user_id = $1
       ORDER BY created_at DESC
       LIMIT $2`,
      [userId, Math.min(Math.max(limit || 50, 1), 100)]
    );

    const countRes = await this.db.query(
      `SELECT COUNT(*)::int AS unread_count
       FROM user_notifications
       WHERE user_id = $1 AND is_read = false`,
      [userId]
    );

    return {
      notifications: res.rows.map((r) => ({
        id: r.id,
        userId: r.user_id,
        title: r.title,
        body: r.body,
        category: r.category,
        reference: r.reference,
        data: r.data,
        isRead: r.is_read,
        readAt: r.read_at,
        createdAt: r.created_at,
        group: notificationGroup(r)
      })),
      unreadCount: countRes.rows[0]?.unread_count || 0
    };
  }

  async markAsRead(userId: string, notificationId: string) {
    await this.db.query(
      `UPDATE user_notifications
       SET is_read = true, read_at = NOW(), updated_at = NOW()
       WHERE id = $1 AND user_id = $2`,
      [notificationId, userId]
    );
    return { success: true };
  }

  async markAllAsRead(userId: string) {
    await this.db.query(
      `UPDATE user_notifications
       SET is_read = true, read_at = NOW(), updated_at = NOW()
       WHERE user_id = $1 AND is_read = false`,
      [userId]
    );
    return { success: true };
  }

  /** Stores an in-app notification and sends the same text as a push notification to the user's phones. */
  async createNotification(dto: CreateNotificationDto) {
    try {
      const data = { ...(dto.data || {}), ...(dto.route ? { route: dto.route } : {}) };
      const res = await this.db.query(
        `INSERT INTO user_notifications (user_id, title, body, category, reference, data)
         VALUES ($1, $2, $3, $4, $5, $6)
         RETURNING id, user_id, title, body, category, reference, data, is_read, created_at`,
        [dto.userId, dto.title, dto.body, dto.category || 'message', dto.reference || null, JSON.stringify(data)]
      );

      // Push is best-effort and never delays or fails the action that caused it.
      this.push
        .sendToUser(dto.userId, {
          title: dto.title,
          body: dto.body,
          route: dto.route,
          category: dto.category,
          reference: dto.reference,
          data: dto.data
        })
        .catch((err) => this.logger.warn(`Push dispatch failed for user ${dto.userId}: ${err.message}`));

      return res.rows[0];
    } catch (err: any) {
      this.logger.error(`Failed to create user notification: ${err.message}`);
      return null;
    }
  }

  /** Notifies every user holding one of the roles (default: the operations staff). Never throws. */
  async notifyRoles(dto: Omit<CreateNotificationDto, 'userId'>, roles: string[] = ['admin', 'operations'], excludeUserId?: string) {
    try {
      const staff = await this.db.query(`SELECT DISTINCT user_id FROM role_memberships WHERE role = ANY($1::text[])`, [roles]);
      for (const s of staff.rows) {
        if (excludeUserId && s.user_id === excludeUserId) continue;
        await this.createNotification({ ...dto, userId: s.user_id });
      }
    } catch (err: any) {
      this.logger.warn(`notifyRoles failed: ${err.message}`);
    }
  }

  /**
   * Tells the customer who their chauffeur is, in the app and by email, as soon as a chauffeur and vehicle are assigned to
   * the journey (or changed). Shows the chauffeur's name and the vehicle, not a personal phone number: the customer reaches
   * the chauffeur through the in-app conversation and always has the dispatch number. Never throws and never blocks.
   */
  async notifyCustomerChauffeurAssigned(jobId: string, opts: { changed?: boolean } = {}) {
    try {
      const j = (await this.db.query(
        `SELECT j.id, j.pickup_at, j.pickup_address, j.dropoff_address, b.id AS booking_id, b.public_reference, b.customer_user_id, b.booker_name, b.booker_email,
                c.id AS chauffeur_id, c.full_name AS chauffeur_name, c.callsign,
                pv.id AS vehicle_id, pv.make, pv.model, pv.colour, pv.registration_plate
         FROM booking_jobs j JOIN bookings b ON b.id = j.booking_id
         LEFT JOIN chauffeurs c ON c.id = j.assigned_chauffeur_id LEFT JOIN physical_vehicles pv ON pv.id = j.assigned_vehicle_id
         WHERE j.id = $1`, [jobId]
      )).rows[0];
      if (!j || !j.chauffeur_id) return;
      const vehicle = [j.colour, j.make, j.model].filter(Boolean).join(' ') + (j.registration_plate ? ` (${j.registration_plate})` : '');
      const when = j.pickup_at ? new Date(j.pickup_at).toLocaleString('en-GB', { timeZone: 'Europe/London', dateStyle: 'full', timeStyle: 'short' }) : 'the agreed time';
      const first = String(j.chauffeur_name || '').trim().split(/\s+/)[0] || 'Your chauffeur';
      // The customer is told once per chauffeur/vehicle pair; a different pair after an earlier notice is a change of chauffeur.
      const pair = createHash('md5').update(`${j.chauffeur_id}:${j.vehicle_id || ''}`).digest('hex').slice(0, 12);
      const pairKey = `${jobId}-${pair}`;
      const prior = (await this.db.query(`SELECT data->>'pairKey' AS k FROM user_notifications WHERE user_id = $1 AND category = 'booking_update' AND data->>'chauffeurNotice' = $2`, [j.customer_user_id, jobId])).rows;
      if (prior.some((r: any) => r.k === pairKey)) return;
      const changed = opts.changed ?? prior.length > 0;
      opts = { ...opts, changed };
      const title = opts.changed ? 'Your chauffeur has changed' : 'Your chauffeur is confirmed';
      const body = `${j.public_reference}: ${j.chauffeur_name} will drive you in ${vehicle || 'your vehicle'}.`.slice(0, 220);

      if (j.customer_user_id) {
        await this.createNotification({ userId: j.customer_user_id, title, body, category: 'booking_update', reference: j.public_reference, route: `/(customer)/trip/${j.public_reference}`, data: { chauffeurName: j.chauffeur_name, vehicle, chauffeurNotice: jobId, pairKey } });
      }
      // Text / WhatsApp, to the customer's choice. Once per chauffeur and vehicle pair, like the email.
      await this.messaging.chauffeurAssigned({ bookingId: j.booking_id, reference: j.public_reference, pair, changed: !!opts.changed, chauffeurFirstName: first, vehicle: [j.colour, j.make, j.model].filter(Boolean).join(' '), pickupAt: j.pickup_at });
      if (j.booker_email) {
        // event_key is limited to 100 characters, so the chauffeur/vehicle pair is folded into a short hash.
        const key = `chauffeur-assigned-${jobId}-${pair}`;
        const exists = (await this.db.query(`SELECT 1 FROM email_outbox WHERE event_key = $1`, [key])).rows.length;
        if (!exists) {
          const subject = `${opts.changed ? 'Your chauffeur has changed' : 'Your chauffeur is confirmed'}: ${j.public_reference} - Comfort Chauffeurs`;
          const text = `Dear ${j.booker_name},

${opts.changed ? 'We have changed the chauffeur for your journey.' : 'Your chauffeur has confirmed your journey.'}

` +
            `Booking: ${j.public_reference}
Chauffeur: ${j.chauffeur_name}${j.callsign ? ` (${j.callsign})` : ''}
Vehicle: ${vehicle || 'to be confirmed'}
Pickup: ${when}
From: ${j.pickup_address}
To: ${j.dropoff_address}

` +
            `${first} will look after you on the day. You can message your chauffeur from the Comfort Chauffeurs app once the journey is close, and our dispatch team is always available on +44 20 3617 1118.

Warm regards,
Comfort Chauffeurs Concierge`;
          await this.db.query(
            `INSERT INTO email_outbox (event_key, associated_record_type, associated_record_id, template, recipient, reply_to, subject, payload, status)
             VALUES ($1,'booking',$2,'chauffeur_assigned',$3,$4,$5,$6,'pending') ON CONFLICT DO NOTHING`,
            [key, j.booking_id, j.booker_email, process.env.EMAIL_FROM || 'info@comfortchauffeur.com', subject,
             JSON.stringify({ reference: j.public_reference, type: 'chauffeur_assigned', senderName: 'Comfort Chauffeurs', senderEmail: process.env.EMAIL_FROM || 'info@comfortchauffeur.com', subject, rawContent: text, submittedAt: new Date().toISOString() })]
          );
        }
      }
    } catch (err: any) {
      this.logger.warn(`notifyCustomerChauffeurAssigned failed: ${err.message}`);
    }
  }

  /** Queues one email through the outbox. The event key makes it safe to call twice: the second call does nothing. Never throws. */
  async queueEmail(opts: { eventKey: string; recordType: string; recordId: string; template: string; to: string; subject: string; payload: Record<string, any> }) {
    try {
      if (!opts.to) return;
      const from = process.env.EMAIL_FROM || 'info@comfortchauffeur.com';
      await this.db.query(
        `INSERT INTO email_outbox (event_key, associated_record_type, associated_record_id, template, recipient, reply_to, subject, payload, status)
         VALUES ($1,$2,$3,$4,$5,$6,$7,$8,'pending') ON CONFLICT DO NOTHING`,
        [opts.eventKey.slice(0, 100), opts.recordType, opts.recordId, opts.template, opts.to, from, opts.subject,
         JSON.stringify({ senderName: 'Comfort Chauffeurs', senderEmail: from, subject: opts.subject, submittedAt: new Date().toISOString(), ...opts.payload })]
      );
    } catch (err: any) {
      this.logger.warn(`queueEmail failed: ${err.message}`);
    }
  }

  /** Notifies a company chauffeur by their chauffeur record id. Never throws. */
  async notifyChauffeur(chauffeurId: string, dto: Omit<CreateNotificationDto, 'userId'>) {
    try {
      const r = await this.db.query(`SELECT user_id FROM chauffeurs WHERE id = $1`, [chauffeurId]);
      if (r.rows[0]?.user_id) await this.createNotification({ ...dto, userId: r.rows[0].user_id });
    } catch (err: any) {
      this.logger.warn(`notifyChauffeur failed: ${err.message}`);
    }
  }

  async getPreferences(userId: string) {
    const r = await this.db.query(`SELECT push_enabled FROM notification_preferences WHERE user_id = $1`, [userId]);
    const devices = await this.db.query(`SELECT device_token FROM user_devices WHERE user_id = $1`, [userId]);
    return {
      pushEnabled: r.rows.length ? r.rows[0].push_enabled : true,
      registeredDevices: devices.rows.filter((d: any) => PushService.isExpoToken(d.device_token)).length
    };
  }

  async setPreferences(userId: string, pushEnabled: boolean) {
    await this.db.query(
      `INSERT INTO notification_preferences (user_id, push_enabled, updated_at) VALUES ($1, $2, NOW())
       ON CONFLICT (user_id) DO UPDATE SET push_enabled = $2, updated_at = NOW()`,
      [userId, pushEnabled]
    );
    return this.getPreferences(userId);
  }

  /** Sends a test notification to the caller so they can confirm push works on their phone. */
  async sendTest(userId: string) {
    const created = await this.createNotification({
      userId,
      title: 'Comfort Chauffeurs test notification',
      body: 'If you can read this on your phone, push notifications are working.',
      category: 'alert'
    });
    return { sent: !!created, ...(await this.getPreferences(userId)) };
  }
}
