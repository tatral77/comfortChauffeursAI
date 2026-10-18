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
    purpose: 'email_verify' | 'password_reset'
  ) {
    const token = crypto.randomBytes(32).toString('base64url');
    const isReset = purpose === 'password_reset';
    const ttlMs = isReset ? 60 * 60 * 1000 : 24 * 60 * 60 * 1000;
    const web = process.env.WEB_BASE_URL || 'http://localhost:3000';
    const link = `${web}/auth/${isReset ? 'reset-password' : 'verify-email'}?token=${token}`;
    const subject = isReset
      ? 'Reset your Comfort Chauffeurs password'
      : 'Verify your Comfort Chauffeurs email';
    const intro = isReset
      ? 'A password reset was requested for your account. This link is valid for 1 hour. If you did not ask for it, you can ignore this email.'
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

  async verifyEmail(token: string) {
    const userId = await this.consumeOneTimeToken(token, 'email_verify');
    await this.db.query(`UPDATE profiles SET email_verified_at = NOW() WHERE id = $1`, [userId]);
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

  async resetPassword(token: string, newPassword: string) {
    const userId = await this.consumeOneTimeToken(token, 'password_reset');
    const hash = await this.hashPassword(newPassword);
    await this.db.transaction(async (client) => {
      await client.query(
        `UPDATE profiles
         SET password_hash = $1, token_version = token_version + 1,
             failed_login_attempts = 0, locked_until = NULL,
             email_verified_at = COALESCE(email_verified_at, NOW())
         WHERE id = $2`,
        [hash, userId]
      );
      await client.query(
        `UPDATE refresh_tokens SET revoked_at = NOW() WHERE user_id = $1 AND revoked_at IS NULL`,
        [userId]
      );
    });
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
