import { BadRequestException, ConflictException, ForbiddenException, Injectable, Logger, NotFoundException, UnauthorizedException } from '@nestjs/common';
import * as crypto from 'crypto';
import { DatabaseService } from '../database/database.service';
import { NotificationsService } from '../notifications/notifications.service';
import { AuthService } from './auth.service';

const PASSWORD_MIN = 10;
const PASSWORD_MAX = 128;
const PHONE = /^[+0-9()\-\s]{6,30}$/;

/** What a signed-in person can do with their own account: edit details, change password, download their data, ask to close it. */
@Injectable()
export class AccountService {
  private readonly logger = new Logger(AccountService.name);

  constructor(
    private readonly db: DatabaseService,
    private readonly auth: AuthService,
    private readonly notifications: NotificationsService
  ) {}

  private async audit(userId: string, action: string, metadata: object = {}) {
    await this.db
      .query(
        `INSERT INTO audit_events (actor_user_id, actor_role, entity_type, entity_id, action, metadata) VALUES ($1::uuid, 'user', 'profile', $1::text, $2, $3)`,
        [userId, action, JSON.stringify(metadata)]
      )
      .catch((e) => this.logger.warn(`audit write failed: ${e.message}`));
  }

  async updateProfile(userId: string, dto: { fullName?: string; phone?: string | null }) {
    const sets: string[] = [];
    const params: any[] = [userId];
    if (dto.fullName !== undefined) {
      const name = String(dto.fullName).trim();
      if (name.length < 2 || name.length > 120) throw new BadRequestException('Your name must be 2 to 120 characters.');
      params.push(name);
      sets.push(`full_name = $${params.length}`);
    }
    if (dto.phone !== undefined) {
      const phone = dto.phone === null ? '' : String(dto.phone).trim();
      if (phone && !PHONE.test(phone)) throw new BadRequestException('Enter a valid phone number.');
      params.push(phone || null);
      sets.push(`phone = $${params.length}`);
    }
    if (!sets.length) throw new BadRequestException('Nothing to change.');
    await this.db.query(`UPDATE profiles SET ${sets.join(', ')}, updated_at = NOW() WHERE id = $1`, params);
    await this.audit(userId, 'profile.updated', { fields: Object.keys(dto) });
    return this.auth.getProfile(userId);
  }

  /** Needs the current password. Signs the person out everywhere afterwards (every device must sign in again). */
  async changePassword(userId: string, currentPassword: string, newPassword: string) {
    if (typeof newPassword !== 'string' || newPassword.length < PASSWORD_MIN || newPassword.length > PASSWORD_MAX) {
      throw new BadRequestException(`Choose a password of ${PASSWORD_MIN} to ${PASSWORD_MAX} characters.`);
    }
    if (newPassword === currentPassword) throw new BadRequestException('Choose a password different from the current one.');
    const row = (await this.db.query(`SELECT password_hash FROM profiles WHERE id = $1`, [userId])).rows[0];
    if (!row) throw new NotFoundException('Account not found.');
    const ok = await this.auth.verifyPassword(String(currentPassword || ''), row.password_hash);
    if (!ok.valid) throw new UnauthorizedException('Your current password is not correct.');
    const hash = await this.auth.hashPassword(newPassword);
    await this.db.transaction(async (client) => {
      await client.query(`UPDATE profiles SET password_hash = $2, token_version = token_version + 1, failed_login_attempts = 0, locked_until = NULL WHERE id = $1`, [userId, hash]);
      await client.query(`UPDATE refresh_tokens SET revoked_at = NOW() WHERE user_id = $1 AND revoked_at IS NULL`, [userId]);
    });
    await this.audit(userId, 'password.changed');
    return { success: true, signedOut: true };
  }

  /** Everything we hold that belongs to this person, as one document. Internal staff notes and other people's data are left out. */
  async exportData(userId: string) {
    const q = async (sql: string, p: any[] = [userId]) => (await this.db.query(sql, p)).rows;
    const profile = await this.auth.getProfile(userId);
    const bookings = await q(
      `SELECT b.public_reference, b.booking_type, b.status, b.booker_name, b.booker_email, b.booker_phone, b.passenger_name, b.passenger_phone, b.submitted_at,
              j.service_type, j.pickup_address, j.dropoff_address, j.pickup_at, j.passengers, j.large_suitcases, j.cabin_bags, j.notes
       FROM bookings b LEFT JOIN booking_jobs j ON j.booking_id = b.id WHERE b.customer_user_id = $1 ORDER BY b.submitted_at`
    );
    const quotes = await q(
      `SELECT b.public_reference, v.version_number, v.status, v.total_pence, v.currency, v.issued_at, v.expires_at
       FROM quote_versions v JOIN bookings b ON b.id = v.booking_id WHERE b.customer_user_id = $1 AND v.status <> 'draft' ORDER BY v.created_at`
    );
    const changes = await q(`SELECT b.public_reference, c.request_type, c.details, c.status, c.created_at FROM change_requests c JOIN bookings b ON b.id = c.booking_id WHERE c.requested_by_user_id = $1 ORDER BY c.created_at`);
    const cancellations = await q(`SELECT b.public_reference, c.reason, c.status, c.cancellation_fee_pence, c.created_at FROM cancellation_requests c JOIN bookings b ON b.id = c.booking_id WHERE c.requested_by_user_id = $1 ORDER BY c.created_at`);
    const messages = await q(`SELECT b.public_reference, m.message AS body, m.created_at FROM booking_messages m JOIN bookings b ON b.id = m.booking_id WHERE m.sender_user_id = $1 AND m.visibility = 'customer' ORDER BY m.created_at`);
    const reviews = await q(`SELECT rating, punctuality_rating, professionalism_rating, vehicle_condition_rating, comfort_rating, comment, created_at FROM customer_reviews WHERE customer_user_id = $1 ORDER BY created_at`);
    const notifications = await q(`SELECT title, body, created_at FROM user_notifications WHERE user_id = $1 ORDER BY created_at DESC LIMIT 500`);
    await this.audit(userId, 'account.exported');
    return {
      exportedAt: new Date().toISOString(),
      note: 'This is the personal data we hold for your account. Financial records (invoices, payments) are kept for legal reasons and are available from our office on request.',
      profile: { fullName: profile.fullName, email: profile.email, phone: profile.phone || null, memberSince: profile.createdAt, roles: profile.roles },
      bookings,
      quotations: quotes,
      changeRequests: changes,
      cancellationRequests: cancellations,
      messagesYouSent: messages,
      reviewsYouWrote: reviews,
      notifications
    };
  }

  // ---- closing an account ----

  async requestDeletion(userId: string, reason?: string) {
    const p = await this.auth.getProfile(userId);
    if (p.roles.some((r) => r !== 'customer')) {
      throw new ForbiddenException('This account has staff or partner access, so it cannot be closed here. Please contact the office.');
    }
    const open = await this.db.query(
      `SELECT 1 FROM bookings WHERE customer_user_id = $1 AND status IN ('requested', 'awaiting_acceptance', 'confirmed', 'in_progress') LIMIT 1`, [userId]
    );
    if (open.rows.length) throw new ConflictException('You have a booking that is not finished. Please cancel it or wait until it is completed before closing your account.');
    let id: string;
    try {
      id = (
        await this.db.query(
          `INSERT INTO account_deletion_requests (user_id, email_at_request, reason) VALUES ($1, $2, $3) RETURNING id`,
          [userId, p.email, String(reason || '').trim().slice(0, 500) || null]
        )
      ).rows[0].id;
    } catch (e: any) {
      if (e.code === '23505') throw new ConflictException('You have already asked us to close your account. We will confirm by email.');
      throw e;
    }
    await this.audit(userId, 'account.deletion_requested', { requestId: id });
    await this.notifications.notifyRoles({ title: 'Account closure requested', body: `${p.fullName} (${p.email}) asked to close their account.`.slice(0, 200), category: 'alert', route: '/(admin)/customers', data: { requestId: id } }, ['admin', 'customer_support']);
    return { id, status: 'pending' };
  }

  async myDeletionRequest(userId: string) {
    return (await this.db.query(`SELECT id, status, created_at FROM account_deletion_requests WHERE user_id = $1 ORDER BY created_at DESC LIMIT 1`, [userId])).rows[0] || null;
  }

  async withdrawDeletion(userId: string) {
    const r = await this.db.query(`UPDATE account_deletion_requests SET status = 'withdrawn', handled_at = NOW() WHERE user_id = $1 AND status = 'pending' RETURNING id`, [userId]);
    if (!r.rows.length) throw new NotFoundException('There is no waiting request.');
    await this.audit(userId, 'account.deletion_withdrawn');
    return { status: 'withdrawn' };
  }

  async listDeletionRequests(status?: string) {
    return (
      await this.db.query(
        `SELECT r.id, r.user_id, r.email_at_request, r.reason, r.status, r.staff_note, r.created_at, r.handled_at, p.full_name,
                (SELECT COUNT(*)::int FROM bookings b WHERE b.customer_user_id = r.user_id) AS bookings
         FROM account_deletion_requests r LEFT JOIN profiles p ON p.id = r.user_id
         ${status ? 'WHERE r.status = $1' : ''} ORDER BY (r.status = 'pending') DESC, r.created_at DESC LIMIT 100`,
        status ? [status] : []
      )
    ).rows;
  }

  /**
   * Completing a closure removes the personal details and sign-in. Bookings, quotations and money records stay (legal and accounting
   * reasons) but no longer point to a usable account. Refuses while a booking is unfinished.
   */
  async decideDeletion(actorId: string, id: string, action: string, note?: string) {
    if (!['complete', 'reject'].includes(action)) throw new BadRequestException('Action must be complete or reject.');
    const req = (await this.db.query(`SELECT * FROM account_deletion_requests WHERE id = $1`, [id])).rows[0];
    if (!req) throw new NotFoundException('Request not found.');
    if (req.status !== 'pending') throw new ConflictException(`This request was already ${req.status}.`);
    if (action === 'reject' && String(note || '').trim().length < 5) throw new BadRequestException('Give the customer a reason (at least 5 characters).');
    if (action === 'complete') {
      const open = await this.db.query(`SELECT 1 FROM bookings WHERE customer_user_id = $1 AND status IN ('requested', 'awaiting_acceptance', 'confirmed', 'in_progress') LIMIT 1`, [req.user_id]);
      if (open.rows.length) throw new ConflictException('This customer has an unfinished booking. Complete or cancel it first.');
      const roles = (await this.db.query(`SELECT role FROM role_memberships WHERE user_id = $1`, [req.user_id])).rows.map((r: any) => r.role);
      if (roles.some((r: string) => r !== 'customer')) throw new ForbiddenException('This account has staff or partner access and cannot be closed this way.');
      await this.db.transaction(async (client) => {
        await client.query(
          `UPDATE profiles SET email = $2, full_name = 'Closed account', phone = NULL, password_hash = $3, status = 'suspended',
                  token_version = token_version + 1, updated_at = NOW() WHERE id = $1`,
          [req.user_id, `closed+${String(req.user_id).slice(0, 8)}@invalid.example`, `scrypt$0$0$0$00$${crypto.randomBytes(16).toString('hex')}`]
        );
        await client.query(`UPDATE refresh_tokens SET revoked_at = NOW() WHERE user_id = $1 AND revoked_at IS NULL`, [req.user_id]);
        await client.query(`DELETE FROM user_devices WHERE user_id = $1`, [req.user_id]);
        await client.query(`DELETE FROM user_notifications WHERE user_id = $1`, [req.user_id]);
      });
    }
    const status = action === 'complete' ? 'completed' : 'rejected';
    await this.db.query(`UPDATE account_deletion_requests SET status = $2, staff_note = $3, handled_by = $4, handled_at = NOW() WHERE id = $1`, [id, status, note || null, actorId]);
    await this.db.query(
      `INSERT INTO audit_events (actor_user_id, actor_role, entity_type, entity_id, action, metadata) VALUES ($1, 'staff', 'profile', $2, $3, $4)`,
      [actorId, req.user_id, `account.deletion_${status}`, JSON.stringify({ requestId: id, note: note || null })]
    );
    // The person can no longer sign in after completion, so the confirmation goes to the address they used at the time.
    await this.notifications.queueEmail({
      eventKey: `account-deletion-${id}-${status}`,
      recordType: 'profile',
      recordId: req.user_id,
      template: 'partner_decision',
      to: req.email_at_request,
      subject: status === 'completed' ? 'Comfort Chauffeurs: your account has been closed' : 'Comfort Chauffeurs: we could not close your account',
      payload: {
        type: 'partner_decision', reference: String(id).slice(0, 8),
        heading: status === 'completed' ? 'Your account has been closed' : 'Your account stays open',
        badge: 'Account', ctaLabel: '', ctaUrl: '',
        rawContent: status === 'completed'
          ? 'As you asked, we have closed your Comfort Chauffeurs account and removed your name, phone number and sign-in. We keep booking and payment records as the law requires.\n\nWarm regards,\nComfort Chauffeurs'
          : `We could not close your account.\n\nReason: ${note}\n\nPlease contact us if you have questions.\n\nWarm regards,\nComfort Chauffeurs`,
        plainText: status === 'completed'
          ? 'As you asked, we have closed your Comfort Chauffeurs account and removed your name, phone number and sign-in. We keep booking and payment records as the law requires.'
          : `We could not close your account. Reason: ${note}`
      }
    });
    return { id, status };
  }
}
