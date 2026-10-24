import { Injectable, NotFoundException, BadRequestException, ConflictException, HttpException, HttpStatus } from '@nestjs/common';
import { BUSINESS_INFO } from '@comfort-chauffeurs/contracts';
import { DatabaseService } from '../database/database.service';
import { NotificationsService } from '../notifications/notifications.service';
import { MessagesService } from './messages.service';

type Role = 'customer' | 'chauffeur' | 'staff';
const STAFF_ROLES = ['admin', 'operations', 'dispatcher', 'customer_support'];

/**
 * The conversation about one job between its customer, its assigned chauffeur and dispatch.
 *  - It exists only once a chauffeur is assigned, so a supplier that merely bid on the job can never read or write in it.
 *  - Nobody's phone number or email travels in it: the customer and the chauffeur reach each other through the app, and the
 *    customer always has the dispatch number.
 *  - It closes a configurable time after the job ends. Attachments are not supported.
 */
@Injectable()
export class ConversationsService {
  constructor(
    private readonly db: DatabaseService,
    private readonly notifications: NotificationsService,
    private readonly bookingMessages: MessagesService
  ) {}

  private async settings() {
    const v = (await this.db.query(`SELECT value FROM business_settings WHERE key = 'messaging'`)).rows[0]?.value || {};
    return { closesHours: Number(v.driverChatClosesHoursAfterJob ?? 24), maxLen: Number(v.maxMessageLength ?? 1000), perMinute: Number(v.maxMessagesPerMinute ?? 20) };
  }

  private async resolve(user: { id: string; roles: string[] }, jobId: string) {
    const j = (await this.db.query(
      `SELECT j.id, j.booking_id, j.assigned_chauffeur_id, j.service_status, j.is_cancelled, j.pickup_at,
              b.public_reference, b.customer_user_id, b.booker_name,
              c.user_id AS chauffeur_user_id, c.callsign, c.full_name AS chauffeur_name,
              EXISTS (SELECT 1 FROM assignments a WHERE a.job_id = j.id AND a.status = 'acknowledged') AS chauffeur_confirmed,
              (SELECT MAX(occurred_at) FROM ride_status_history h WHERE h.job_id = j.id AND h.new_status IN ('completed', 'no_show')) AS ended_at
       FROM booking_jobs j JOIN bookings b ON b.id = j.booking_id LEFT JOIN chauffeurs c ON c.id = j.assigned_chauffeur_id WHERE j.id = $1`, [jobId]
    )).rows[0];
    if (!j) throw new NotFoundException('Job not found.');
    let role: Role | null = null;
    if (user.roles.some((r) => STAFF_ROLES.includes(r))) role = 'staff';
    else if (j.customer_user_id && j.customer_user_id === user.id) role = 'customer';
    else if (j.chauffeur_user_id && j.chauffeur_user_id === user.id) role = 'chauffeur';
    // Anyone else (including a supplier that only bid) gets the same answer as for a job that does not exist.
    if (!role) throw new NotFoundException('Job not found.');
    if (role !== 'staff' && !j.assigned_chauffeur_id) throw new ConflictException('Messaging opens once a chauffeur has been assigned to the journey.');
    // The customer is not told about a chauffeur until that chauffeur has accepted the job.
    if (role === 'customer' && !j.chauffeur_confirmed) throw new ConflictException('Messaging opens once your chauffeur has confirmed the journey.');
    return { role, j };
  }

  private first(name?: string | null) { return (name || '').trim().split(/\s+/)[0] || null; }

  private async closed(j: any) {
    const st = await this.settings();
    if (j.is_cancelled) return { closed: true, reason: 'This journey was cancelled.' };
    if (j.ended_at && Date.now() > new Date(j.ended_at).getTime() + st.closesHours * 3600000) return { closed: true, reason: `Messaging closed ${st.closesHours} hours after the journey.` };
    return { closed: false, reason: null };
  }

  async get(user: any, jobId: string) {
    const { role, j } = await this.resolve(user, jobId);
    const scope = `driver:${jobId}`;
    const rows = (await this.db.query(
      `SELECT id, sender_user_id, sender_name, sender_role, message, created_at FROM booking_messages WHERE channel = 'driver' AND job_id = $1 ORDER BY created_at ASC LIMIT 500`, [jobId]
    )).rows;
    const lastRead = (await this.db.query(`SELECT last_read_at FROM message_reads WHERE user_id = $1 AND scope_key = $2`, [user.id, scope])).rows[0]?.last_read_at;
    const cutoff = lastRead ? new Date(lastRead).getTime() : 0;
    const unread = rows.filter((r: any) => r.sender_user_id !== user.id && new Date(r.created_at).getTime() > cutoff).length;
    const c = await this.closed(j);
    return {
      jobId,
      bookingReference: role === 'chauffeur' ? undefined : j.public_reference,
      yourRole: role,
      participants: {
        customer: this.first(j.booker_name),
        chauffeur: j.assigned_chauffeur_id ? this.first(j.chauffeur_name) || j.callsign : null,
        dispatch: 'Comfort Chauffeurs'
      },
      canSend: !c.closed && (role === 'staff' || !!j.assigned_chauffeur_id),
      closedReason: c.reason,
      unreadCount: unread,
      dispatchPhone: BUSINESS_INFO.phone,
      dispatchPhoneTel: BUSINESS_INFO.phoneTel,
      messages: rows.map((r: any) => ({ id: r.id, from: r.sender_role, name: r.sender_name, mine: r.sender_user_id === user.id, text: r.message, at: r.created_at }))
    };
  }

  async send(user: any, jobId: string, text: string) {
    const { role, j } = await this.resolve(user, jobId);
    const st = await this.settings();
    const body = (text || '').trim();
    if (!body) throw new BadRequestException('Message cannot be empty.');
    if (body.length > st.maxLen) throw new BadRequestException(`Messages can be up to ${st.maxLen} characters.`);
    const c = await this.closed(j);
    if (c.closed) throw new ConflictException(c.reason || 'This conversation is closed.');
    const recent = (await this.db.query(`SELECT COUNT(*)::int AS n FROM booking_messages WHERE sender_user_id = $1 AND created_at > NOW() - interval '1 minute'`, [user.id])).rows[0].n;
    if (recent >= st.perMinute) throw new HttpException('You are sending messages too quickly. Please wait a moment.', HttpStatus.TOO_MANY_REQUESTS);

    const senderName = role === 'customer' ? this.first(j.booker_name) || 'Customer' : role === 'chauffeur' ? this.first(j.chauffeur_name) || j.callsign || 'Chauffeur' : 'Comfort Chauffeurs';
    const row = (await this.db.query(
      `INSERT INTO booking_messages (booking_id, job_id, channel, sender_user_id, sender_name, sender_role, message, visibility)
       VALUES ($1,$2,'driver',$3,$4,$5,$6,'internal') RETURNING id, created_at`,
      [j.booking_id, jobId, user.id, senderName, role === 'staff' ? 'dispatch' : role, body]
    )).rows[0];
    // The sender has by definition read everything up to now.
    await this.markRead(user.id, jobId);

    // Notifications are best effort: a failed push never affects the message or the booking.
    const preview = body.length > 90 ? `${body.slice(0, 87)}...` : body;
    const toChauffeur = j.chauffeur_user_id && role !== 'chauffeur';
    const toCustomer = j.customer_user_id && role !== 'customer' && j.chauffeur_confirmed;
    if (toChauffeur) {
      this.notifications.createNotification({ userId: j.chauffeur_user_id, title: `Message from ${role === 'customer' ? 'the customer' : 'dispatch'}`, body: preview, category: 'chat', reference: j.public_reference, route: `/chat/${jobId}`, data: { chat: true, jobId } }).catch(() => undefined);
    }
    if (toCustomer) {
      this.notifications.createNotification({ userId: j.customer_user_id, title: `Message from ${role === 'chauffeur' ? 'your chauffeur' : 'Comfort Chauffeurs'}`, body: preview, category: 'chat', reference: j.public_reference, route: `/chat/${jobId}`, data: { chat: true, jobId } }).catch(() => undefined);
    }
    if (role !== 'staff') {
      this.notifications.notifyRoles({ title: `${role === 'customer' ? 'Customer' : 'Chauffeur'} message`, body: `${j.public_reference}: ${preview}`.slice(0, 220), category: 'chat', reference: j.public_reference, route: `/chat/${jobId}`, data: { chat: true, jobId, bookingId: j.booking_id } }, ['admin', 'operations'], user.id).catch(() => undefined);
    }
    return { id: row.id, at: row.created_at };
  }

  async markRead(userId: string, jobId: string) {
    await this.db.query(
      `INSERT INTO message_reads (user_id, scope_key, last_read_at) VALUES ($1, $2, NOW())
       ON CONFLICT (user_id, scope_key) DO UPDATE SET last_read_at = NOW()`, [userId, `driver:${jobId}`]
    );
    // The alerts for this conversation are read too, so the chat badge and the bell stay in step.
    await this.db.query(
      `UPDATE user_notifications SET is_read = true, read_at = NOW() WHERE user_id = $1 AND category = 'chat' AND is_read = false AND data->>'jobId' = $2`,
      [userId, jobId]
    );
    return { success: true };
  }

  async markReadChecked(user: any, jobId: string) {
    await this.resolve(user, jobId);
    return this.markRead(user.id, jobId);
  }

  /** Every journey conversation this person is part of, newest activity first, with the last message and what is unread. */
  private async listJobs(user: any) {
    const isStaff = user.roles.some((r: string) => STAFF_ROLES.includes(r));
    const rows = (await this.db.query(
      `SELECT j.id AS job_id, j.pickup_at, j.pickup_address, j.is_cancelled, j.service_status, b.public_reference, b.booker_name, b.customer_user_id,
              c.full_name AS chauffeur_name, c.callsign, c.user_id AS chauffeur_user_id,
              lm.message AS last_text, lm.created_at AS last_at, lm.sender_role AS last_from, lm.sender_user_id AS last_sender,
              COALESCE(u.unread, 0)::int AS unread
       FROM booking_jobs j JOIN bookings b ON b.id = j.booking_id JOIN chauffeurs c ON c.id = j.assigned_chauffeur_id
       LEFT JOIN LATERAL (SELECT m.message, m.created_at, m.sender_role, m.sender_user_id FROM booking_messages m WHERE m.channel = 'driver' AND m.job_id = j.id ORDER BY m.created_at DESC LIMIT 1) lm ON TRUE
       LEFT JOIN LATERAL (SELECT COUNT(*) AS unread FROM booking_messages m LEFT JOIN message_reads r ON r.user_id = $1 AND r.scope_key = 'driver:' || j.id::text
                          WHERE m.channel = 'driver' AND m.job_id = j.id AND m.sender_user_id <> $1 AND m.created_at > COALESCE(r.last_read_at, 'epoch')) u ON TRUE
       WHERE ($2::boolean OR c.user_id = $1 OR (b.customer_user_id = $1 AND EXISTS (SELECT 1 FROM assignments a WHERE a.job_id = j.id AND a.status = 'acknowledged')))
         AND (lm.created_at IS NOT NULL OR (j.pickup_at > NOW() - interval '3 days' AND j.pickup_at < NOW() + interval '30 days' AND NOT j.is_cancelled))
       ORDER BY COALESCE(lm.created_at, j.pickup_at) DESC LIMIT 100`,
      [user.id, isStaff]
    )).rows;
    const first = (n?: string | null) => (n || '').trim().split(/\s+/)[0] || null;
    return rows.map((r: any) => {
      const role: Role = isStaff ? 'staff' : r.customer_user_id === user.id ? 'customer' : 'chauffeur';
      return {
        jobId: r.job_id,
        bookingReference: role === 'chauffeur' ? undefined : r.public_reference,
        yourRole: role,
        title: role === 'customer' ? (first(r.chauffeur_name) || r.callsign || 'Your chauffeur') : role === 'chauffeur' ? (first(r.booker_name) || 'Customer') : `${r.public_reference}`,
        subtitle: role === 'staff' ? `${first(r.booker_name) || 'Customer'} and ${first(r.chauffeur_name) || r.callsign}` : r.pickup_address,
        pickupAt: r.pickup_at,
        cancelled: r.is_cancelled,
        last: r.last_text ? { text: r.last_text, at: r.last_at, from: r.last_from, mine: r.last_sender === user.id } : null,
        unread: r.unread
      };
    });
  }

  /** Conversations with something new for this person, newest first (drives badges on the phone). */
  private async unreadJobs(user: any) {
    const isStaff = user.roles.some((r: string) => STAFF_ROLES.includes(r));
    const rows = (await this.db.query(
      `SELECT j.id AS job_id, b.public_reference, b.id AS booking_id, (b.customer_user_id = $1) AS is_customer, COUNT(m.id)::int AS unread, MAX(m.created_at) AS last_at
       FROM booking_messages m JOIN booking_jobs j ON j.id = m.job_id JOIN bookings b ON b.id = j.booking_id LEFT JOIN chauffeurs c ON c.id = j.assigned_chauffeur_id
       LEFT JOIN message_reads r ON r.user_id = $1 AND r.scope_key = 'driver:' || j.id::text
       WHERE m.channel = 'driver' AND m.sender_user_id <> $1 AND m.created_at > COALESCE(r.last_read_at, 'epoch')
         AND ($2::boolean OR (b.customer_user_id = $1 AND j.assigned_chauffeur_id IS NOT NULL AND EXISTS (SELECT 1 FROM assignments a WHERE a.job_id = j.id AND a.status = 'acknowledged')) OR c.user_id = $1)
       GROUP BY j.id, b.public_reference, b.id ORDER BY last_at DESC LIMIT 50`,
      [user.id, isStaff]
    )).rows;
    return { total: rows.reduce((a: number, r: any) => a + r.unread, 0), conversations: rows.map((r: any) => ({ jobId: r.job_id, bookingId: r.booking_id, bookingReference: isStaff || r.is_customer ? r.public_reference : undefined, unread: r.unread, lastAt: r.last_at })) };
  }

  // ---- Messages between the customer and the Comfort Chauffeurs office about a booking (not tied to a chauffeur).
  // They appear in the same Chats list under the key "booking_<bookingId>", so everything a customer receives is in one place.

  private isStaff(user: any) { return user.roles.some((r: string) => STAFF_ROLES.includes(r)); }

  private async bookingFor(user: any, bookingId: string) {
    const b = (await this.db.query(`SELECT id, public_reference, customer_user_id, booker_name FROM bookings WHERE id = $1`, [bookingId])).rows[0];
    if (!b) throw new NotFoundException('Booking not found.');
    const staff = this.isStaff(user);
    if (!staff && b.customer_user_id !== user.id) throw new NotFoundException('Booking not found.');
    return { b, staff };
  }

  async getBooking(user: any, bookingId: string) {
    const { b, staff } = await this.bookingFor(user, bookingId);
    const rows = (await this.db.query(
      `SELECT id, sender_user_id, sender_name, message, created_at FROM booking_messages WHERE channel = 'booking' AND booking_id = $1 AND visibility = 'customer' ORDER BY created_at ASC LIMIT 500`, [bookingId]
    )).rows;
    const lastRead = (await this.db.query(`SELECT last_read_at FROM message_reads WHERE user_id = $1 AND scope_key = $2`, [user.id, `booking:${bookingId}`])).rows[0]?.last_read_at;
    const cutoff = lastRead ? new Date(lastRead).getTime() : 0;
    return {
      jobId: `booking_${bookingId}`,
      bookingReference: b.public_reference,
      yourRole: staff ? 'staff' : 'customer',
      participants: { customer: this.first(b.booker_name), chauffeur: null, dispatch: 'Comfort Chauffeurs' },
      canSend: true,
      closedReason: null,
      unreadCount: rows.filter((r: any) => r.sender_user_id !== user.id && new Date(r.created_at).getTime() > cutoff).length,
      dispatchPhone: BUSINESS_INFO.phone,
      dispatchPhoneTel: BUSINESS_INFO.phoneTel,
      messages: rows.map((r: any) => ({
        id: r.id,
        from: r.sender_user_id === b.customer_user_id ? 'customer' : 'dispatch',
        name: r.sender_user_id === b.customer_user_id ? this.first(b.booker_name) || 'Customer' : 'Comfort Chauffeurs',
        mine: r.sender_user_id === user.id,
        text: r.message,
        at: r.created_at
      }))
    };
  }

  async sendBooking(user: any, bookingId: string, text: string) {
    await this.bookingFor(user, bookingId);
    const body = (text || '').trim();
    if (!body) throw new BadRequestException('Message cannot be empty.');
    const st = await this.settings();
    if (body.length > st.maxLen) throw new BadRequestException(`Messages can be up to ${st.maxLen} characters.`);
    const sent = await this.bookingMessages.sendMessage(bookingId, { message: body, visibility: 'customer' } as any, user);
    await this.markReadBooking(user.id, bookingId);
    return { id: sent.id, at: sent.createdAt };
  }

  async markReadBooking(userId: string, bookingId: string) {
    await this.db.query(
      `INSERT INTO message_reads (user_id, scope_key, last_read_at) VALUES ($1, $2, NOW())
       ON CONFLICT (user_id, scope_key) DO UPDATE SET last_read_at = NOW()`, [userId, `booking:${bookingId}`]
    );
    await this.db.query(
      `UPDATE user_notifications SET is_read = true, read_at = NOW() WHERE user_id = $1 AND category = 'chat' AND is_read = false AND data->>'threadId' = $2`,
      [userId, `booking_${bookingId}`]
    );
    return { success: true };
  }

  async markReadBookingChecked(user: any, bookingId: string) {
    await this.bookingFor(user, bookingId);
    return this.markReadBooking(user.id, bookingId);
  }

  private async bookingThreads(user: any) {
    const staff = this.isStaff(user);
    // Chauffeurs have no office thread; customers see their own bookings, staff see every booking that has messages.
    if (!staff && !user.roles.includes('customer')) return [];
    const rows = (await this.db.query(
      `SELECT b.id, b.public_reference, b.booker_name, lm.message AS last_text, lm.created_at AS last_at, lm.sender_user_id AS last_sender,
              COALESCE(u.unread, 0)::int AS unread
       FROM bookings b
       JOIN LATERAL (SELECT m.message, m.created_at, m.sender_user_id FROM booking_messages m WHERE m.channel = 'booking' AND m.booking_id = b.id AND m.visibility = 'customer' ORDER BY m.created_at DESC LIMIT 1) lm ON TRUE
       LEFT JOIN LATERAL (SELECT COUNT(*) AS unread FROM booking_messages m LEFT JOIN message_reads r ON r.user_id = $1 AND r.scope_key = 'booking:' || b.id::text
                          WHERE m.channel = 'booking' AND m.booking_id = b.id AND m.visibility = 'customer' AND m.sender_user_id <> $1 AND m.created_at > COALESCE(r.last_read_at, 'epoch')) u ON TRUE
       WHERE ($2::boolean OR b.customer_user_id = $1)
       ORDER BY lm.created_at DESC LIMIT 100`,
      [user.id, staff]
    )).rows;
    return rows.map((r: any) => ({
      jobId: `booking_${r.id}`,
      bookingReference: r.public_reference,
      yourRole: staff ? 'staff' : 'customer',
      title: staff ? `${r.public_reference}` : 'Comfort Chauffeurs',
      subtitle: staff ? `${this.first(r.booker_name) || 'Customer'} and the office` : `Messages about ${r.public_reference}`,
      pickupAt: null,
      cancelled: false,
      last: { text: r.last_text, at: r.last_at, from: r.last_sender === user.id ? 'me' : 'dispatch', mine: r.last_sender === user.id },
      unread: r.unread
    }));
  }

  /** Every conversation this person is part of (chauffeur chats and office messages), newest activity first. */
  async list(user: any) {
    const [jobs, bookings] = await Promise.all([this.listJobs(user), this.bookingThreads(user)]);
    const at = (x: any) => new Date(x.last?.at || x.pickupAt || 0).getTime();
    return [...jobs, ...bookings].sort((a: any, b: any) => at(b) - at(a));
  }

  async unread(user: any) {
    const jobs = await this.unreadJobs(user);
    const threads = (await this.bookingThreads(user)).filter((t: any) => t.unread > 0);
    const conversations = [
      ...jobs.conversations,
      ...threads.map((t: any) => ({ jobId: t.jobId, bookingId: t.jobId.slice('booking_'.length), bookingReference: t.bookingReference, unread: t.unread, lastAt: t.last?.at }))
    ];
    return { total: jobs.total + threads.reduce((a: number, t: any) => a + t.unread, 0), conversations };
  }
}
