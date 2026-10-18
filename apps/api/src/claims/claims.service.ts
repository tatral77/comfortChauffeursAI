import {
  Injectable,
  BadRequestException,
  NotFoundException,
  ConflictException,
  HttpException,
  HttpStatus,
  Logger
} from '@nestjs/common';
import { DatabaseService } from '../database/database.service';
import { UserProfile } from '@comfort-chauffeurs/contracts';
import * as crypto from 'crypto';

@Injectable()
export class ClaimsService {
  private readonly logger = new Logger(ClaimsService.name);

  constructor(private readonly db: DatabaseService) {}

  private hashToken(token: string): string {
    return crypto.createHash('sha256').update(token.trim()).digest('hex');
  }

  async requestClaimToken(publicReference: string, user: UserProfile): Promise<{ message: string }> {
    const cleanRef = publicReference.trim().toUpperCase();

    const bookingRes = await this.db.query(
      `SELECT id, public_reference, booker_email, customer_user_id
       FROM bookings WHERE UPPER(public_reference) = $1`,
      [cleanRef]
    );

    if (bookingRes.rows.length === 0) {
      throw new NotFoundException(`Booking with reference '${cleanRef}' was not found.`);
    }

    const booking = bookingRes.rows[0];

    // Check if already claimed by this or another user
    if (booking.customer_user_id) {
      if (booking.customer_user_id === user.id) {
        throw new BadRequestException('This booking is already linked to your account.');
      }
      throw new ConflictException(
        'This booking has already been claimed and linked to another registered account.'
      );
    }

    // Generate random 6-digit claim verification token
    const token = crypto.randomInt(100000, 1000000).toString();
    const tokenHash = this.hashToken(token);
    const expiresAt = new Date(Date.now() + 15 * 60 * 1000); // 24 hours

    await this.db.transaction(async (client) => {
      // Invalidate existing tokens for this booking
      await client.query(
        `UPDATE booking_claim_tokens
         SET consumed_at = NOW()
         WHERE booking_id = $1 AND consumed_at IS NULL`,
        [booking.id]
      );

      // Insert new token
      await client.query(
        `INSERT INTO booking_claim_tokens (booking_id, token_hash, recipient_email, expires_at)
         VALUES ($1, $2, $3, $4)`,
        [booking.id, tokenHash, booking.booker_email, expiresAt]
      );

      // Queue verification email to the booking's original email
      const emailPayload = {
        reference: booking.public_reference,
        type: 'booking_claim_verification',
        senderName: 'Comfort Chauffeurs Security',
        senderEmail: 'security@comfortchauffeur.com',
        subject: `Your Booking Claim Code [${booking.public_reference}]`,
        rawContent: `Dear Client,\n\nA request was made to link your booking (${booking.public_reference}) to an account.\n\nYour one-time verification code is:\n${token}\n\nThis code will expire in 15 minutes. If you did not request this, please contact info@comfortchauffeur.com immediately.`,
        fullData: {
          publicReference: booking.public_reference,
          recipientEmail: booking.booker_email,
          // Needed to render the email; the outbox redacts it from the stored payload once sent.
          token
        },
        submittedAt: new Date().toISOString()
      };

      await client.query(
        `INSERT INTO email_outbox (event_key, associated_record_type, associated_record_id, template, recipient, subject, payload)
         VALUES ($1, 'booking_claim', $2, 'claim_verification', $3, $4, $5)`,
        [
          `claim-${booking.id}-${Date.now()}`,
          booking.id,
          booking.booker_email,
          `Booking Claim Verification Code - ${booking.public_reference}`,
          JSON.stringify(emailPayload)
        ]
      );
    });

    this.logger.log(`Issued claim verification code for booking ${booking.public_reference}`);

    return {
      message: `A 6-digit verification code has been dispatched to the email on file (${this.maskEmail(booking.booker_email)}). Please enter it below to confirm ownership.`
    };
  }

  async verifyClaimToken(
    publicReference: string,
    token: string,
    user: UserProfile
  ): Promise<{ success: boolean; message: string }> {
    const cleanRef = publicReference.trim().toUpperCase();
    const tokenHash = this.hashToken(token);

    const bookingRes = await this.db.query(
      `SELECT id, public_reference, customer_user_id
       FROM bookings WHERE UPPER(public_reference) = $1`,
      [cleanRef]
    );

    if (bookingRes.rows.length === 0) {
      throw new NotFoundException(`Booking with reference '${cleanRef}' not found.`);
    }

    const booking = bookingRes.rows[0];

    if (booking.customer_user_id) {
      if (booking.customer_user_id === user.id) {
        return { success: true, message: 'This booking is already claimed by your account.' };
      }
      throw new ConflictException(
        'This booking has already been claimed by another registered account.'
      );
    }

    // Look at the newest outstanding code for this booking, whatever the submitted value is,
    // so every wrong guess is counted against it (brute-force lockout).
    const tokenRes = await this.db.query(
      `SELECT id, token_hash, expires_at, consumed_at, attempts
       FROM booking_claim_tokens
       WHERE booking_id = $1
       ORDER BY created_at DESC LIMIT 1`,
      [booking.id]
    );

    if (tokenRes.rows.length === 0) {
      throw new BadRequestException('Invalid verification code.');
    }

    const claimRecord = tokenRes.rows[0];

    if (claimRecord.consumed_at) {
      throw new BadRequestException('This verification code has already been consumed.');
    }

    if (new Date(claimRecord.expires_at) < new Date()) {
      throw new BadRequestException('This verification code has expired. Please request a new code.');
    }

    if (Number(claimRecord.attempts) >= 5) {
      throw new HttpException(
        'Too many incorrect attempts. Please request a new verification code.',
        HttpStatus.TOO_MANY_REQUESTS
      );
    }

    const a1 = Buffer.from(claimRecord.token_hash);
    const a2 = Buffer.from(tokenHash);
    const matches = a1.length === a2.length && crypto.timingSafeEqual(a1, a2);
    if (!matches) {
      await this.db.query(`UPDATE booking_claim_tokens SET attempts = attempts + 1 WHERE id = $1`, [
        claimRecord.id
      ]);
      throw new BadRequestException('Invalid verification code.');
    }

    // Atomic transaction: mark token consumed, assign customer_user_id, write audit event
    await this.db.transaction(async (client) => {
      await client.query(
        `UPDATE booking_claim_tokens
         SET consumed_at = NOW()
         WHERE id = $1`,
        [claimRecord.id]
      );

      await client.query(
        `UPDATE bookings
         SET customer_user_id = $1,
             updated_at = NOW()
         WHERE id = $2 AND customer_user_id IS NULL`,
        [user.id, booking.id]
      );

      await client.query(
        `INSERT INTO audit_events (actor_user_id, actor_role, entity_type, entity_id, action, metadata)
         VALUES ($1, 'customer', 'booking', $2, 'claim', $3)`,
        [user.id, booking.id, JSON.stringify({ publicReference: booking.public_reference })]
      );
    });

    this.logger.log(`Booking ${booking.public_reference} claimed by user ${user.id}`);

    return {
      success: true,
      message: `Booking ${booking.public_reference} has been successfully verified and linked to your account.`
    };
  }

  private maskEmail(email: string): string {
    const parts = email.split('@');
    if (parts.length !== 2) return '***';
    const name = parts[0];
    const masked = name.length > 2 ? `${name[0]}***${name[name.length - 1]}` : `${name[0]}***`;
    return `${masked}@${parts[1]}`;
  }
}
