import {
  Injectable,
  NotFoundException,
  ForbiddenException,
  BadRequestException
} from '@nestjs/common';
import { DatabaseService } from '../database/database.service';
import { NotificationsService } from '../notifications/notifications.service';
import {
  BookingMessageDto,
  SendBookingMessageDto,
  UserProfile
} from '@comfort-chauffeurs/contracts';

@Injectable()
export class MessagesService {
  constructor(
    private readonly db: DatabaseService,
    private readonly notificationsService: NotificationsService
  ) {}

  async getMessages(bookingId: string, user: UserProfile): Promise<BookingMessageDto[]> {
    const bRes = await this.db.query(
      `SELECT id, public_reference, customer_user_id FROM bookings WHERE id = $1`,
      [bookingId]
    );

    if (bRes.rows.length === 0) {
      throw new NotFoundException(`Booking with ID '${bookingId}' was not found.`);
    }

    const booking = bRes.rows[0];
    const isStaff = user.roles.some((r) =>
      ['admin', 'operations', 'customer_support'].includes(r)
    );

    if (!isStaff && booking.customer_user_id !== user.id) {
      throw new ForbiddenException('Access denied to booking messages.');
    }

    let query = `
      SELECT id, booking_id, sender_name, message, visibility, created_at
      FROM booking_messages
      WHERE booking_id = $1 AND channel = 'booking'
    `;
    const params: any[] = [bookingId];

    if (!isStaff) {
      query += ` AND visibility = 'customer'`;
    }

    query += ` ORDER BY created_at ASC`;

    const res = await this.db.query(query, params);

    return res.rows.map((r) => ({
      id: r.id,
      bookingId: r.booking_id,
      senderName: r.sender_name,
      message: r.message,
      visibility: r.visibility,
      createdAt: r.created_at
    }));
  }

  async sendMessage(
    bookingId: string,
    dto: SendBookingMessageDto,
    user: UserProfile
  ): Promise<BookingMessageDto> {
    if (!dto.message || !dto.message.trim()) {
      throw new BadRequestException('Message cannot be empty.');
    }

    const bRes = await this.db.query(
      `SELECT id, public_reference, customer_user_id FROM bookings WHERE id = $1`,
      [bookingId]
    );

    if (bRes.rows.length === 0) {
      throw new NotFoundException(`Booking with ID '${bookingId}' was not found.`);
    }

    const booking = bRes.rows[0];
    const isStaff = user.roles.some((r) =>
      ['admin', 'operations', 'customer_support'].includes(r)
    );

    if (!isStaff && booking.customer_user_id !== user.id) {
      throw new ForbiddenException('Access denied to send messages for this booking.');
    }

    // Customers can ONLY post customer-visible messages
    const visibility = isStaff ? (dto.visibility === 'internal' ? 'internal' : 'customer') : 'customer';

    const res = await this.db.query(
      `INSERT INTO booking_messages (booking_id, sender_user_id, sender_name, message, visibility)
       VALUES ($1, $2, $3, $4, $5)
       RETURNING id, booking_id, sender_name, message, visibility, created_at`,
      [bookingId, user.id, user.fullName || 'User', dto.message.trim(), visibility]
    );

    const msg = res.rows[0];

    if (visibility === 'internal') {
      await this.db.query(
        `INSERT INTO audit_events (actor_user_id, actor_role, entity_type, entity_id, action, metadata)
         VALUES ($1, 'staff', 'booking_message', $2, 'create_internal_note', $3)`,
        [user.id, msg.id, JSON.stringify({ bookingId })]
      );
    } else {
      // Customer visible message: notify recipient
      if (isStaff) {
        if (booking.customer_user_id) {
          await this.notificationsService.createNotification({
            userId: booking.customer_user_id,
            title: `Comfort Chauffeurs: New Message`,
            body: `${user.fullName || 'Operations Desk'}: ${dto.message.trim()}`,
            category: 'chat',
            reference: booking.public_reference,
            route: `/chat/booking_${bookingId}`,
            data: { chat: true, bookingId, threadId: `booking_${bookingId}`, publicReference: booking.public_reference }
          });
        }
      } else {
        // Customer sent message: notify staff members
        const staffRes = await this.db.query(
          `SELECT DISTINCT user_id FROM role_memberships WHERE role IN ('admin', 'operations')`
        );
        for (const staff of staffRes.rows) {
          await this.notificationsService.createNotification({
            userId: staff.user_id,
            title: `Client Message: ${booking.public_reference}`,
            body: `${user.fullName || 'Client'}: ${dto.message.trim()}`,
            category: 'chat',
            reference: booking.public_reference,
            route: `/chat/booking_${bookingId}`,
            data: { chat: true, bookingId, threadId: `booking_${bookingId}`, publicReference: booking.public_reference }
          });
        }
      }
    }

    return {
      id: msg.id,
      bookingId: msg.booking_id,
      senderName: msg.sender_name,
      message: msg.message,
      visibility: msg.visibility,
      createdAt: msg.created_at
    };
  }
}
