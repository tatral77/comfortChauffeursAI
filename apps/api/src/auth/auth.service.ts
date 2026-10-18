import {
  Injectable,
  UnauthorizedException,
  ConflictException,
  ForbiddenException,
  NotFoundException
} from '@nestjs/common';
import { DatabaseService } from '../database/database.service';
import {
  LoginDto,
  RegisterDto,
  AuthResponseDto,
  UserProfile,
  UserRole
} from '@comfort-chauffeurs/contracts';
import { signJwt } from './jwt.util';
import * as crypto from 'crypto';

@Injectable()
export class AuthService {
  constructor(private readonly db: DatabaseService) {}

  hashPassword(password: string): string {
    const salt = crypto.randomBytes(16).toString('hex');
    const hash = crypto.pbkdf2Sync(password, salt, 1000, 64, 'sha512').toString('hex');
    return `${salt}:${hash}`;
  }

  verifyPassword(password: string, storedHash: string): boolean {
    const parts = storedHash.split(':');
    if (parts.length !== 2) return false;
    const [salt, originalHash] = parts;
    const testHash = crypto.pbkdf2Sync(password, salt, 1000, 64, 'sha512').toString('hex');
    return crypto.timingSafeEqual(Buffer.from(testHash, 'hex'), Buffer.from(originalHash, 'hex'));
  }

  async register(dto: RegisterDto): Promise<AuthResponseDto> {
    const existing = await this.db.query(`SELECT id FROM profiles WHERE email = $1`, [
      dto.email.toLowerCase().trim()
    ]);
    if (existing.rows.length > 0) {
      throw new ConflictException('An account with this email address already exists.');
    }

    const passwordHash = this.hashPassword(dto.password);
    const email = dto.email.toLowerCase().trim();

    return this.db.transaction(async (client) => {
      const pRes = await client.query(
        `INSERT INTO profiles (email, full_name, phone, password_hash, status)
         VALUES ($1, $2, $3, $4, 'active')
         RETURNING id, email, full_name, phone, status, created_at`,
        [email, dto.fullName.trim(), dto.phone?.trim() || null, passwordHash]
      );

      const user = pRes.rows[0];

      // Assign default 'customer' role
      await client.query(
        `INSERT INTO role_memberships (user_id, role)
         VALUES ($1, 'customer')`,
        [user.id]
      );

      // Auto-link any previous guest bookings made with this email address
      await client.query(
        `UPDATE bookings
         SET customer_user_id = $1
         WHERE LOWER(booker_email) = $2`,
        [user.id, email]
      );

      const roles: UserRole[] = ['customer'];
      const profile: UserProfile = {
        id: user.id,
        email: user.email,
        fullName: user.full_name,
        phone: user.phone,
        roles,
        status: user.status,
        createdAt: user.created_at
      };

      const token = signJwt({
        sub: profile.id,
        email: profile.email,
        fullName: profile.fullName,
        roles: profile.roles
      });

      return {
        user: profile,
        token,
        expiresInSeconds: 86400
      };
    });
  }

  async login(dto: LoginDto): Promise<AuthResponseDto> {
    const email = dto.email.toLowerCase().trim();
    const res = await this.db.query(
      `SELECT id, email, full_name, phone, password_hash, status, created_at
       FROM profiles WHERE email = $1`,
      [email]
    );

    if (res.rows.length === 0) {
      throw new UnauthorizedException('Invalid email address or password.');
    }

    const user = res.rows[0];

    if (user.status === 'suspended') {
      throw new ForbiddenException('Your account has been suspended. Please contact our office.');
    }

    const isValid = this.verifyPassword(dto.password, user.password_hash);
    if (!isValid) {
      throw new UnauthorizedException('Invalid email address or password.');
    }

    // Fetch user roles
    const rolesRes = await this.db.query(
      `SELECT role FROM role_memberships WHERE user_id = $1`,
      [user.id]
    );
    const roles: UserRole[] = rolesRes.rows.map((r) => r.role as UserRole);

    const profile: UserProfile = {
      id: user.id,
      email: user.email,
      fullName: user.full_name,
      phone: user.phone,
      roles,
      capabilities: this.getCapabilitiesForRoles(roles),
      status: user.status,
      createdAt: user.created_at
    };

    const token = signJwt({
      sub: profile.id,
      email: profile.email,
      fullName: profile.fullName,
      roles: profile.roles
    });

    return {
      user: profile,
      token,
      expiresInSeconds: 86400
    };
  }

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
        'finance:all'
      ],
      operations: [
        'bookings:manage',
        'quotes:manage',
        'dispatch:manage',
        'resources:manage',
        'audit:read'
      ],
      dispatcher: [
        'dispatch:manage',
        'bookings:read',
        'resources:read'
      ],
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
      customer: [
        'customer:book',
        'customer:quotes',
        'customer:trips',
        'customer:claim'
      ],
      finance: [
        'finance:billing',
        'finance:expenses',
        'quotes:read'
      ],
      content_editor: [
        'content:manage'
      ],
      customer_support: [
        'enquiries:manage',
        'bookings:read',
        'messages:reply'
      ]
    };

    const caps = new Set<string>();
    for (const r of roles) {
      const list = roleCaps[r] || [];
      for (const c of list) caps.add(c);
    }
    return Array.from(caps);
  }

  async getProfile(userId: string): Promise<UserProfile> {
    const res = await this.db.query(
      `SELECT id, email, full_name, phone, status, created_at
       FROM profiles WHERE id = $1`,
      [userId]
    );

    if (res.rows.length === 0) {
      throw new NotFoundException('User profile not found.');
    }

    const user = res.rows[0];
    const rolesRes = await this.db.query(
      `SELECT role FROM role_memberships WHERE user_id = $1`,
      [user.id]
    );
    const roles: UserRole[] = rolesRes.rows.map((r) => r.role as UserRole);

    return {
      id: user.id,
      email: user.email,
      fullName: user.full_name,
      phone: user.phone,
      roles,
      capabilities: this.getCapabilitiesForRoles(roles),
      status: user.status,
      createdAt: user.created_at
    };
  }

  async refresh(token: string): Promise<AuthResponseDto> {
    const { verifyJwt } = require('./jwt.util');
    const payload = verifyJwt(token);
    if (!payload || !payload.sub) {
      throw new UnauthorizedException('Invalid or expired authentication token.');
    }

    const profile = await this.getProfile(payload.sub);
    if (profile.status === 'suspended') {
      throw new ForbiddenException('Your account has been suspended.');
    }

    const newToken = signJwt({
      sub: profile.id,
      email: profile.email,
      fullName: profile.fullName,
      roles: profile.roles
    });

    return {
      user: profile,
      token: newToken,
      expiresInSeconds: 86400
    };
  }

  async registerDevice(userId: string, dto: { deviceToken: string; platform: string; deviceModel?: string }) {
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
    await this.db.query(
      `DELETE FROM user_devices WHERE user_id = $1 AND device_token = $2;`,
      [userId, deviceToken]
    );
    return { success: true };
  }
}
