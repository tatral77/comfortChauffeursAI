import {
  Injectable,
  UnauthorizedException,
  ConflictException,
  ForbiddenException,
  NotFoundException,
  BadRequestException,
  HttpException,
  HttpStatus
} from '@nestjs/common';
import { DatabaseService } from '../database/database.service';
import { AuthResponseDto, UserProfile, UserRole } from '@comfort-chauffeurs/contracts';
import { signJwt, getAccessTtlSeconds } from './jwt.util';
import { LoginRequestDto, RegisterRequestDto } from './dto/auth.dto';
import * as crypto from 'crypto';
import { promisify } from 'util';

const scryptAsync = promisify(crypto.scrypt) as (
  password: string,
  salt: Buffer,
  keylen: number,
  options: crypto.ScryptOptions
) => Promise<Buffer>;

const SCRYPT = { N: 32768, r: 8, p: 1, maxmem: 128 * 1024 * 1024 };
const REFRESH_TTL_MS = 30 * 24 * 60 * 60 * 1000;
const MAX_FAILED_LOGINS = 5;
const LOCK_MINUTES = 15;

const sha256 = (v: string) => crypto.createHash('sha256').update(v).digest('hex');

@Injectable()
export class AuthService {
  constructor(private readonly db: DatabaseService) {}

  // ---------- password hashing (scrypt; legacy PBKDF2-1000 verified then upgraded) ----------

  async hashPassword(password: string): Promise<string> {
    const salt = crypto.randomBytes(16);
    const key = await scryptAsync(password, salt, 64, SCRYPT);
    return `scrypt$${SCRYPT.N}$${SCRYPT.r}$${SCRYPT.p}$${salt.toString('hex')}$${key.toString('hex')}`;
  }

  async verifyPassword(
    password: string,
    stored: string
  ): Promise<{ valid: boolean; needsRehash: boolean }> {
    try {
      if (stored.startsWith('scrypt$')) {
        const [, n, r, p, saltHex, hashHex] = stored.split('$');
        const expected = Buffer.from(hashHex, 'hex');
        const key = await scryptAsync(password, Buffer.from(saltHex, 'hex'), expected.length, {
          N: Number(n),
          r: Number(r),
          p: Number(p),
          maxmem: SCRYPT.maxmem
        });
        return {
          valid: key.length === expected.length && crypto.timingSafeEqual(key, expected),
          needsRehash: Number(n) < SCRYPT.N
        };
      }
      // legacy "salt:hash" PBKDF2 (1000 iterations)
      const parts = stored.split(':');
      if (parts.length !== 2) return { valid: false, needsRehash: false };
      const expected = Buffer.from(parts[1], 'hex');
      const test = crypto.pbkdf2Sync(password, parts[0], 1000, 64, 'sha512');
      const valid = test.length === expected.length && crypto.timingSafeEqual(test, expected);
      return { valid, needsRehash: valid };
    } catch {
      return { valid: false, needsRehash: false };
    }
  }

  // ---------- sessions ----------

  private async issueSession(
    profile: UserProfile,
    tokenVersion: number,
    familyId?: string
  ): Promise<AuthResponseDto> {
    const token = signJwt({
      sub: profile.id,
      email: profile.email,
      fullName: profile.fullName,
      roles: profile.roles,
      tv: tokenVersion
    });
    const refreshToken = crypto.randomBytes(48).toString('base64url');
    await this.db.query(
      `INSERT INTO refresh_tokens (user_id, family_id, token_hash, expires_at)
       VALUES ($1, $2, $3, $4)`,
      [
        profile.id,
        familyId || crypto.randomUUID(),
        sha256(refreshToken),
        new Date(Date.now() + REFRESH_TTL_MS)
      ]
    );
    return { user: profile, token, refreshToken, expiresInSeconds: getAccessTtlSeconds() };
  }

  async register(dto: RegisterRequestDto): Promise<AuthResponseDto> {
    const email = dto.email.toLowerCase().trim();
    const existing = await this.db.query(`SELECT id FROM profiles WHERE email = $1`, [email]);
    if (existing.rows.length > 0) {
      throw new ConflictException('An account with this email address already exists.');
    }

    const passwordHash = await this.hashPassword(dto.password);

    const user = await this.db.transaction(async (client) => {
      const pRes = await client.query(
        `INSERT INTO profiles (email, full_name, phone, password_hash, status)
         VALUES ($1, $2, $3, $4, 'active')
         RETURNING id`,
        [email, dto.fullName.trim(), dto.phone?.trim() || null, passwordHash]
      );
      await client.query(`INSERT INTO role_memberships (user_id, role) VALUES ($1, 'customer')`, [
        pRes.rows[0].id
      ]);
      // Guest bookings are NOT linked by typed email: the address is unverified.
      // Ownership is only transferred through the one-time code flow in ClaimsService.
      return pRes.rows[0];
    });

    await this.sendOneTimeToken(user.id, email, 'email_verify').catch(() => undefined);
    const { profile, tokenVersion } = await this.getAuthContext(user.id);
    return this.issueSession(profile, tokenVersion);
  }

  async login(dto: LoginRequestDto): Promise<AuthResponseDto> {
    const email = dto.email.toLowerCase().trim();
    const res = await this.db.query(
      `SELECT id, password_hash, status, failed_login_attempts, locked_until
       FROM profiles WHERE email = $1`,
      [email]
    );
    const invalid = new UnauthorizedException('Invalid email address or password.');

    if (res.rows.length === 0) {
      // Spend comparable time so account existence is not revealed by timing.
      await this.verifyPassword(dto.password, 'scrypt$32768$8$1$00$00');
      throw invalid;
    }
    const user = res.rows[0];

    if (user.locked_until && new Date(user.locked_until) > new Date()) {
      throw new HttpException(
        'Too many failed sign-in attempts. Please try again later or reset your password.',
        HttpStatus.TOO_MANY_REQUESTS
      );
    }

    const { valid, needsRehash } = await this.verifyPassword(dto.password, user.password_hash);
    if (!valid) {
      const attempts = Number(user.failed_login_attempts) + 1;
      const lock = attempts >= MAX_FAILED_LOGINS;
      await this.db.query(
        `UPDATE profiles SET failed_login_attempts = $1, locked_until = $2 WHERE id = $3`,
        [lock ? 0 : attempts, lock ? new Date(Date.now() + LOCK_MINUTES * 60000) : null, user.id]
      );
      throw invalid;
    }

    if (user.status === 'suspended') {
      throw new ForbiddenException('Your account has been suspended. Please contact our office.');
    }
    if (user.status === 'pending_verification') {
      throw new ForbiddenException('Please confirm your email address to open your portal. We emailed you a link when you booked; you can ask for a new one below.');
    }

    if (needsRehash) {
      await this.db.query(
        `UPDATE profiles SET failed_login_attempts = 0, locked_until = NULL, password_hash = $2 WHERE id = $1`,
        [user.id, await this.hashPassword(dto.password)]
      );
    } else {
      await this.db.query(
        `UPDATE profiles SET failed_login_attempts = 0, locked_until = NULL WHERE id = $1`,
        [user.id]
      );
    }

    // Guest bookings made before the address was verified (or after the last sign-in) join the account.
    await this.mergeGuestHistory(user.id).catch((e) => this.mergeFailed(e));

    const { profile, tokenVersion } = await this.getAuthContext(user.id);
    return this.issueSession(profile, tokenVersion);
  }

  /** Rotating refresh: each token is single-use; presenting a used one revokes the whole family. */
  async refresh(refreshToken: string): Promise<AuthResponseDto> {
    const res = await this.db.query(
      `SELECT id, user_id, family_id, expires_at, revoked_at FROM refresh_tokens WHERE token_hash = $1`,
      [sha256(refreshToken)]
    );
    if (res.rows.length === 0) {
      throw new UnauthorizedException('Invalid or expired refresh token.');
    }
    const row = res.rows[0];

    if (row.revoked_at) {
      await this.db.query(
        `UPDATE refresh_tokens SET revoked_at = COALESCE(revoked_at, NOW()) WHERE family_id = $1`,
        [row.family_id]
      );
      throw new UnauthorizedException('Refresh token reuse detected. Please sign in again.');
    }
    if (new Date(row.expires_at) < new Date()) {
      throw new UnauthorizedException('Invalid or expired refresh token.');
    }

    // Atomically consume (guards against two parallel refreshes with the same token).
    const consumed = await this.db.query(
      `UPDATE refresh_tokens SET revoked_at = NOW() WHERE id = $1 AND revoked_at IS NULL RETURNING id`,
      [row.id]
    );
    if (consumed.rowCount === 0) {
      throw new UnauthorizedException('Invalid or expired refresh token.');
    }

    const { profile, tokenVersion } = await this.getAuthContext(row.user_id);
    if (profile.status === 'suspended') {
      throw new ForbiddenException('Your account has been suspended.');
    }
    return this.issueSession(profile, tokenVersion, row.family_id);
  }

  /** Invalidates every access token (token_version) and refresh token for the user. */
  async logout(userId: string): Promise<{ success: boolean }> {
    await this.db.transaction(async (client) => {
      await client.query(`UPDATE profiles SET token_version = token_version + 1 WHERE id = $1`, [
        userId
      ]);
      await client.query(
        `UPDATE refresh_tokens SET revoked_at = NOW() WHERE user_id = $1 AND revoked_at IS NULL`,
        [userId]
      );
    });
    return { success: true };
  }

  // ---------- email verification & password reset ----------

  private async sendOneTimeToken(
    userId: string,
    email: string,
    purpose: 'email_verify' | 'password_reset',
    opts: { bookingReference?: string } = {}
  ) {
    const token = crypto.randomBytes(32).toString('base64url');
    const isReset = purpose === 'password_reset';
    const ttlMs = isReset ? 60 * 60 * 1000 : 24 * 60 * 60 * 1000;
    const web = process.env.WEB_BASE_URL || 'http://localhost:3000';
    const link = `${web}/auth/${isReset ? 'reset-password' : 'verify-email'}?token=${token}`;
    const fromBooking = !isReset && !!opts.bookingReference;
    const subject = isReset
      ? 'Reset your Comfort Chauffeurs password'
      : fromBooking
        ? 'Confirm your email to open your Comfort Chauffeurs portal'
        : 'Verify your Comfort Chauffeurs email';
    const intro = isReset
      ? 'A password reset was requested for your account. This link is valid for 1 hour. If you did not ask for it, you can ignore this email.'
      : fromBooking
        ? `Thank you for booking with Comfort Chauffeurs. Your request ${opts.bookingReference} has been received. We also created your customer account with the password you chose. Confirm your email address using the link below to switch your portal on and go straight to it. The link is valid for 24 hours. If this was not you, ignore this email and the account will stay switched off.`
        : 'Please confirm your email address using the link below. It is valid for 24 hours.';

    await this.db.transaction(async (client) => {
      await client.query(
        `UPDATE auth_one_time_tokens SET consumed_at = NOW()
         WHERE user_id = $1 AND purpose = $2 AND consumed_at IS NULL`,
        [userId, purpose]
      );
      await client.query(
        `INSERT INTO auth_one_time_tokens (user_id, purpose, token_hash, expires_at)
         VALUES ($1, $2, $3, $4)`,
        [userId, purpose, sha256(token), new Date(Date.now() + ttlMs)]
      );
      await client.query(
        `INSERT INTO email_outbox (event_key, associated_record_type, associated_record_id, template, recipient, subject, payload)
         VALUES ($1, 'profile', $2, $3, $4, $5, $6)`,
        [
          `auth-${purpose}-${crypto.randomUUID()}`,
          userId,
          isReset ? 'password_reset' : 'email_verification',
          email,
          subject,
          JSON.stringify({
            type: purpose,
            senderName: 'Comfort Chauffeurs Security',
            subject,
            rawContent: `${intro}\n\n${link}`,
            fullData: {},
            submittedAt: new Date().toISOString()
          })
        ]
      );
    });
  }

  /**
   * An account created by a booking. The booking itself goes ahead at once, but the portal stays switched off
   * (status 'pending_verification', no sign-in) until the emailed link is used. An existing account is never touched.
   */
  async createPendingCustomer(input: { email: string; fullName: string; phone?: string; password: string; bookingReference?: string }): Promise<{ created: boolean; userId?: string }> {
    const email = input.email.toLowerCase().trim();
    const existing = await this.db.query(`SELECT id FROM profiles WHERE email = $1`, [email]);
    if (existing.rows.length > 0) return { created: false };
    const passwordHash = await this.hashPassword(input.password);
    let userId: string;
    try {
      userId = await this.db.transaction(async (client) => {
        const p = await client.query(
          `INSERT INTO profiles (email, full_name, phone, password_hash, status) VALUES ($1, $2, $3, $4, 'pending_verification') RETURNING id`,
          [email, input.fullName.trim().slice(0, 120), input.phone?.trim() || null, passwordHash]
        );
        await client.query(`INSERT INTO role_memberships (user_id, role) VALUES ($1, 'customer')`, [p.rows[0].id]);
        return p.rows[0].id;
      });
    } catch (e: any) {
      if (e.code === '23505') return { created: false }; // someone registered the same email a moment ago
      throw e;
    }
    await this.sendOneTimeToken(userId, email, 'email_verify', { bookingReference: input.bookingReference }).catch(() => undefined);
    return { created: true, userId };
  }

  /** A new confirmation link for a portal that is still switched off. Answers the same whether or not the address has an account. */
  async resendConfirmationLink(email: string) {
    const r = await this.db.query(`SELECT id, email, status FROM profiles WHERE email = $1`, [email.toLowerCase().trim()]);
    if (r.rows[0] && r.rows[0].status === 'pending_verification') {
      await this.sendOneTimeToken(r.rows[0].id, r.rows[0].email, 'email_verify', { bookingReference: 'your booking' });
    }
    return { success: true, message: 'If that address is waiting for confirmation, we have sent a new link.' };
  }

  async requestEmailVerification(userId: string) {
    const r = await this.db.query(`SELECT email, email_verified_at FROM profiles WHERE id = $1`, [
      userId
    ]);
    if (r.rows[0] && !r.rows[0].email_verified_at) {
      await this.sendOneTimeToken(userId, r.rows[0].email, 'email_verify');
    }
    return { success: true };
  }

  private async consumeOneTimeToken(token: string, purpose: string): Promise<string> {
    const res = await this.db.query(
      `UPDATE auth_one_time_tokens SET consumed_at = NOW()
       WHERE token_hash = $1 AND purpose = $2 AND consumed_at IS NULL AND expires_at > NOW()
       RETURNING user_id`,
      [sha256(token), purpose]
    );
    if (res.rows.length === 0) {
      throw new BadRequestException('This link is invalid or has expired.');
    }
    return res.rows[0].user_id;
  }

  /**
   * Once the customer has proved they own the email address, every booking made as a guest with that address becomes theirs
   * (with its quotes, invoices and payments, which follow the booking). The address must be verified first: a typed email is not proof.
   */
  private mergeFailed(e: any): number {
    console.warn(`Could not merge guest bookings: ${e?.message}`);
    return 0;
  }

  private async mergeGuestHistory(userId: string): Promise<number> {
    const p = (await this.db.query(`SELECT email, email_verified_at FROM profiles WHERE id = $1`, [userId])).rows[0];
    if (!p || !p.email_verified_at) return 0;
    return this.db.transaction(async (client) => {
      const moved = await client.query(
        `UPDATE bookings SET customer_user_id = $1, updated_at = NOW()
         WHERE customer_user_id IS NULL AND LOWER(TRIM(booker_email)) = LOWER($2) RETURNING id, public_reference`,
        [userId, p.email]
      );
      if (moved.rows.length === 0) return 0;
      const ids = moved.rows.map((r: any) => r.id);
      await client.query(`UPDATE customer_invoices SET customer_id = $1 WHERE customer_id IS NULL AND booking_id = ANY($2::uuid[])`, [userId, ids]);
      await client.query(
        `INSERT INTO audit_events (actor_user_id, actor_role, entity_type, entity_id, action, metadata)
         VALUES ($1, 'customer', 'profile', $2, 'guest_bookings_merged', $3)`,
        [userId, String(userId),JSON.stringify({ count: ids.length, references: moved.rows.map((r: any) => r.public_reference) })]
      );
      return ids.length;
    });
  }

  /** Confirms the address. For an account a booking created this also switches the portal on and signs the customer in. */
  async verifyEmail(token: string): Promise<{ success: true } | (AuthResponseDto & { success: true; activated: true })> {
    const userId = await this.consumeOneTimeToken(token, 'email_verify');
    const r = await this.db.query(
      `UPDATE profiles p SET email_verified_at = NOW(), status = CASE WHEN p.status = 'pending_verification' THEN 'active' ELSE p.status END
       FROM (SELECT status FROM profiles WHERE id = $1) before WHERE p.id = $1 RETURNING before.status AS was`,
      [userId]
    );
    await this.mergeGuestHistory(userId).catch((e) => this.mergeFailed(e));
    if (r.rows[0]?.was === 'pending_verification') {
      const { profile, tokenVersion } = await this.getAuthContext(userId);
      const session = await this.issueSession(profile, tokenVersion);
      return { ...session, success: true, activated: true };
    }
    return { success: true };
  }

  /** Always answers the same way so account existence is not revealed. */
  async requestPasswordReset(email: string) {
    const r = await this.db.query(`SELECT id, email, status FROM profiles WHERE email = $1`, [
      email.toLowerCase().trim()
    ]);
    if (r.rows[0] && r.rows[0].status !== 'suspended') {
      await this.sendOneTimeToken(r.rows[0].id, r.rows[0].email, 'password_reset').catch(
        () => undefined
      );
    }
    return {
      success: true,
      message: 'If an account exists for that address, a reset link has been sent.'
    };
  }

  /**
   * Email sign-in link ("magic link") for customer accounts. Always answers the same way so account existence is not revealed.
   * Only accounts whose sole role is customer can use it (staff, chauffeurs and admins keep their password), and a
   * new link is not sent if one went out in the last minute.
   */
  async requestMagicLink(email: string) {
    const r = await this.db.query(
      `SELECT p.id, p.email, p.status,
              (SELECT COUNT(*) FROM role_memberships m WHERE m.user_id = p.id AND m.role <> 'customer') AS other_roles,
              (SELECT COUNT(*) FROM role_memberships m WHERE m.user_id = p.id AND m.role = 'customer') AS customer_roles,
              (SELECT COUNT(*) FROM auth_one_time_tokens t WHERE t.user_id = p.id AND t.purpose = 'magic_link' AND t.created_at > NOW() - INTERVAL '60 seconds') AS recent
       FROM profiles p WHERE p.email = $1`,
      [email.toLowerCase().trim()]
    );
    const u = r.rows[0];
    if (u && u.status !== 'suspended' && Number(u.other_roles) === 0 && Number(u.customer_roles) > 0 && Number(u.recent) === 0) {
      await this.sendMagicLink(u.id, u.email).catch(() => undefined);
    }
    return { success: true, message: 'If an account exists for that address, a sign-in link has been sent. It is valid for 15 minutes.' };
  }

  private async sendMagicLink(userId: string, email: string) {
    const token = crypto.randomBytes(32).toString('base64url');
    const web = process.env.WEB_BASE_URL || 'http://localhost:3000';
    const link = `${web}/auth/magic?token=${token}`;
    const subject = 'Your Comfort Chauffeurs sign-in link';
    await this.db.transaction(async (client) => {
      await client.query(
        `UPDATE auth_one_time_tokens SET consumed_at = NOW() WHERE user_id = $1 AND purpose = 'magic_link' AND consumed_at IS NULL`,
        [userId]
      );
      await client.query(
        `INSERT INTO auth_one_time_tokens (user_id, purpose, token_hash, expires_at) VALUES ($1, 'magic_link', $2, $3)`,
        [userId, sha256(token), new Date(Date.now() + 15 * 60 * 1000)]
      );
      await client.query(
        `INSERT INTO email_outbox (event_key, associated_record_type, associated_record_id, template, recipient, subject, payload)
         VALUES ($1, 'profile', $2, 'magic_link', $3, $4, $5)`,
        [
          `auth-magic-${crypto.randomUUID()}`,
          userId,
          email,
          subject,
          JSON.stringify({
            type: 'magic_link',
            senderName: 'Comfort Chauffeurs Security',
            subject,
            rawContent: `Use this link to sign in to your Comfort Chauffeurs account. It works once and is valid for 15 minutes. If you did not ask for it, you can ignore this email; nobody can sign in without it.

${link}`,
            fullData: {},
            submittedAt: new Date().toISOString()
          })
        ]
      );
    });
  }

  /** Signs the customer in from the emailed link. Using it also proves the email address, so a waiting account is switched on. */
  async verifyMagicLink(token: string): Promise<AuthResponseDto> {
    const userId = await this.consumeOneTimeToken(token, 'magic_link');
    const u = await this.db.query(`SELECT status FROM profiles WHERE id = $1`, [userId]);
    if (!u.rows[0] || u.rows[0].status === 'suspended') {
      throw new ForbiddenException('Your account has been suspended. Please contact our office.');
    }
    await this.db.query(
      `UPDATE profiles SET email_verified_at = COALESCE(email_verified_at, NOW()),
              status = CASE WHEN status = 'pending_verification' THEN 'active' ELSE status END,
              failed_login_attempts = 0, locked_until = NULL
       WHERE id = $1`,
      [userId]
    );
    await this.mergeGuestHistory(userId).catch((e) => this.mergeFailed(e));
    const { profile, tokenVersion } = await this.getAuthContext(userId);
    return this.issueSession(profile, tokenVersion);
  }

  async resetPassword(token: string, newPassword: string) {
    const userId = await this.consumeOneTimeToken(token, 'password_reset');
    const hash = await this.hashPassword(newPassword);
    await this.db.transaction(async (client) => {
      await client.query(
        `UPDATE profiles
         SET password_hash = $1, token_version = token_version + 1,
             failed_login_attempts = 0, locked_until = NULL,
             email_verified_at = COALESCE(email_verified_at, NOW()),
             status = CASE WHEN status = 'pending_verification' THEN 'active' ELSE status END
         WHERE id = $2`,
        [hash, userId]
      );
      await client.query(
        `UPDATE refresh_tokens SET revoked_at = NOW() WHERE user_id = $1 AND revoked_at IS NULL`,
        [userId]
      );
    });
    await this.mergeGuestHistory(userId).catch((e) => this.mergeFailed(e));
    return { success: true };
  }

  // ---------- capabilities & profile ----------

  getCapabilitiesForRoles(roles: UserRole[]): string[] {
    const roleCaps: Record<string, string[]> = {
      admin: [
        'admin:all',
        'bookings:all',
        'quotes:all',
        'dispatch:all',
        'resources:all',
        'chauffeur:all',
        'content:all',
        'finance:all',
        'finance:refund',
        'finance:credit_note',
        'finance:settlement',
        'finance:payout',
        'finance:invoice',
        'finance:export'
      ],
      operations: [
        'bookings:manage',
        'quotes:manage',
        'dispatch:manage',
        'resources:manage',
        'audit:read'
      ],
      dispatcher: ['dispatch:manage', 'bookings:read', 'resources:read'],
      company_chauffeur: [
        'chauffeur:execute',
        'chauffeur:vehicle_checks',
        'chauffeur:defects',
        'chauffeur:leave'
      ],
      external_chauffeur: [
        'external_chauffeur:execute',
        'external_chauffeur:offers',
        'external_chauffeur:earnings'
      ],
      customer: ['customer:book', 'customer:quotes', 'customer:trips', 'customer:claim'],
      finance: [
        'finance:billing',
        'finance:expenses',
        'finance:refund',
        'finance:credit_note',
        'finance:settlement',
        'finance:payout',
        'finance:invoice',
        'finance:export',
        'quotes:read'
      ],
      content_editor: ['content:manage'],
      customer_support: ['enquiries:manage', 'bookings:read', 'messages:reply']
    };

    const caps = new Set<string>();
    for (const r of roles) {
      const list = roleCaps[r] || [];
      for (const c of list) caps.add(c);
    }
    return Array.from(caps);
  }

  async getAuthContext(userId: string): Promise<{ profile: UserProfile; tokenVersion: number }> {
    const res = await this.db.query(
      `SELECT id, email, full_name, phone, status, created_at, token_version
       FROM profiles WHERE id = $1`,
      [userId]
    );

    if (res.rows.length === 0) {
      throw new NotFoundException('User profile not found.');
    }

    const user = res.rows[0];
    const rolesRes = await this.db.query(`SELECT role FROM role_memberships WHERE user_id = $1`, [
      user.id
    ]);
    const roles: UserRole[] = rolesRes.rows.map((r) => r.role as UserRole);

    return {
      tokenVersion: Number(user.token_version),
      profile: {
        id: user.id,
        email: user.email,
        fullName: user.full_name,
        phone: user.phone,
        roles,
        capabilities: this.getCapabilitiesForRoles(roles),
        status: user.status,
        createdAt: user.created_at
      }
    };
  }

  async getProfile(userId: string): Promise<UserProfile> {
    return (await this.getAuthContext(userId)).profile;
  }

  async registerDevice(
    userId: string,
    dto: { deviceToken: string; platform: string; deviceModel?: string }
  ) {
    await this.db.query(
      `INSERT INTO user_devices (user_id, device_token, platform, device_model, last_active)
       VALUES ($1, $2, $3, $4, NOW())
       ON CONFLICT (user_id, device_token)
       DO UPDATE SET platform = $3, device_model = $4, last_active = NOW();`,
      [userId, dto.deviceToken, dto.platform, dto.deviceModel || null]
    );
    return { success: true };
  }

  async unregisterDevice(userId: string, deviceToken: string) {
    await this.db.query(`DELETE FROM user_devices WHERE user_id = $1 AND device_token = $2;`, [
      userId,
      deviceToken
    ]);
    return { success: true };
  }
}
