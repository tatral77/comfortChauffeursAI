import {
  Injectable,
  NotFoundException,
  ForbiddenException,
  BadRequestException
} from '@nestjs/common';
import { DatabaseService } from '../database/database.service';
import { NotificationsService } from '../notifications/notifications.service';
import {
  CreateChangeRequestDto,
  ChangeRequestDto,
  CreateCancellationRequestDto,
  CancellationRequestDto,
  UserProfile
} from '@comfort-chauffeurs/contracts';

@Injectable()
export class RequestsService {
  constructor(
    private readonly db: DatabaseService,
    private readonly notifications: NotificationsService
  ) {}

  async createChangeRequest(
    dto: CreateChangeRequestDto,
    user: UserProfile
  ): Promise<ChangeRequestDto> {
    const bRes = await this.db.query(
      `SELECT id, customer_user_id, public_reference, status FROM bookings WHERE id = $1`,
      [dto.bookingId]
    );

    if (bRes.rows.length === 0) {
      throw new NotFoundException(`Booking with ID '${dto.bookingId}' was not found.`);
    }

    const booking = bRes.rows[0];
    const isStaff = user.roles.some((r) => ['admin', 'operations'].includes(r));

    if (!isStaff && booking.customer_user_id !== user.id) {
      throw new ForbiddenException('Access denied to submit change request for this booking.');
    }

    if (booking.status === 'cancelled') {
      throw new BadRequestException('Cannot request changes on a cancelled booking.');
    }

    const res = await this.db.query(
      `INSERT INTO change_requests (booking_id, requested_by_user_id, request_type, details, status)
       VALUES ($1, $2, $3, $4, 'pending')
       RETURNING *`,
      [dto.bookingId, user.id, dto.requestType, dto.details]
    );

    const cr = res.rows[0];

    // Audit event
    await this.db.query(
      `INSERT INTO audit_events (actor_user_id, actor_role, entity_type, entity_id, action, metadata)
       VALUES ($1, 'customer', 'change_request', $2, 'create', $3)`,
      [user.id, cr.id, JSON.stringify({ bookingId: dto.bookingId, type: dto.requestType })]
    );

    this.notifications
      .notifyRoles({
        title: 'Change request',
        body: `${booking.public_reference}: ${String(dto.requestType).replace(/_/g, ' ')}. ${String(dto.details || '').slice(0, 120)}`,
        category: 'booking_update',
        reference: booking.public_reference,
        route: `/(admin)/booking/${dto.bookingId}`
      })
      .catch(() => undefined);

    return {
      id: cr.id,
      bookingId: cr.booking_id,
      requestType: cr.request_type,
      details: cr.details,
      status: cr.status,
      staffNotes: cr.staff_notes,
      createdAt: cr.created_at
    };
  }

  async createCancellationRequest(
    dto: CreateCancellationRequestDto,
    user: UserProfile
  ): Promise<CancellationRequestDto> {
    const bRes = await this.db.query(
      `SELECT id, customer_user_id, public_reference, status FROM bookings WHERE id = $1`,
      [dto.bookingId]
    );

    if (bRes.rows.length === 0) {
      throw new NotFoundException(`Booking with ID '${dto.bookingId}' was not found.`);
    }

    const booking = bRes.rows[0];
    const isStaff = user.roles.some((r) => ['admin', 'operations'].includes(r));

    if (!isStaff && booking.customer_user_id !== user.id) {
      throw new ForbiddenException('Access denied to submit cancellation request for this booking.');
    }

    if (booking.status === 'cancelled') {
      throw new BadRequestException('This booking is already cancelled.');
    }

    const res = await this.db.query(
      `INSERT INTO cancellation_requests (booking_id, requested_by_user_id, reason, status)
       VALUES ($1, $2, $3, 'pending')
       RETURNING *`,
      [dto.bookingId, user.id, dto.reason]
    );

    const can = res.rows[0];

    await this.db.query(
      `INSERT INTO audit_events (actor_user_id, actor_role, entity_type, entity_id, action, metadata)
       VALUES ($1, 'customer', 'cancellation_request', $2, 'create', $3)`,
      [user.id, can.id, JSON.stringify({ bookingId: dto.bookingId })]
    );

    this.notifications
      .notifyRoles({
        title: 'Cancellation request',
        body: `${booking.public_reference}: ${String(dto.reason || '').slice(0, 140)}`,
        category: 'alert',
        reference: booking.public_reference,
        route: `/(admin)/booking/${dto.bookingId}`
      })
      .catch(() => undefined);

    return {
      id: can.id,
      bookingId: can.booking_id,
      reason: can.reason,
      status: can.status,
      cancellationFeePence: can.cancellation_fee_pence,
      staffNotes: can.staff_notes,
      createdAt: can.created_at
    };
  }

  async getChangeRequestsForBooking(bookingId: string, user: UserProfile): Promise<ChangeRequestDto[]> {
    const isStaff = user.roles.some((r) => ['admin', 'operations', 'customer_support'].includes(r));
    if (!isStaff) {
      const bRes = await this.db.query(`SELECT customer_user_id FROM bookings WHERE id = $1`, [bookingId]);
      if (bRes.rows.length === 0 || bRes.rows[0].customer_user_id !== user.id) {
        throw new ForbiddenException('Access denied.');
      }
    }

    const res = await this.db.query(
      `SELECT * FROM change_requests WHERE booking_id = $1 ORDER BY created_at DESC`,
      [bookingId]
    );

    return res.rows.map((r) => ({
      id: r.id,
      bookingId: r.booking_id,
      requestType: r.request_type,
      details: r.details,
      status: r.status,
      staffNotes: r.staff_notes,
      createdAt: r.created_at
    }));
  }

  async reviewChangeRequest(
    id: string,
    approve: boolean,
    staffNotes: string,
    staffUser: UserProfile
  ): Promise<ChangeRequestDto> {
    const res = await this.db.query(
      `UPDATE change_requests
       SET status = $1,
           staff_notes = $2,
           reviewed_by_user_id = $3,
           reviewed_at = NOW()
       WHERE id = $4
       RETURNING *`,
      [approve ? 'approved' : 'rejected', staffNotes || null, staffUser.id, id]
    );

    if (res.rows.length === 0) {
      throw new NotFoundException(`Change request '${id}' not found.`);
    }

    const r = res.rows[0];

    await this.db.query(
      `INSERT INTO audit_events (actor_user_id, actor_role, entity_type, entity_id, action, metadata)
       VALUES ($1, 'operations', 'change_request', $2, 'review', $3)`,
      [staffUser.id, id, JSON.stringify({ status: r.status, staffNotes })]
    );

    await this.notifyCustomerOfReview(r.booking_id, 'change', approve, r.staff_notes);

    return {
      id: r.id,
      bookingId: r.booking_id,
      requestType: r.request_type,
      details: r.details,
      status: r.status,
      staffNotes: r.staff_notes,
      createdAt: r.created_at
    };
  }

  async reviewCancellationRequest(
    id: string,
    approve: boolean,
    cancellationFeePence: number,
    staffNotes: string,
    staffUser: UserProfile
  ): Promise<CancellationRequestDto> {
    const result = await this.db.transaction(async (client) => {
      const res = await client.query(
        `UPDATE cancellation_requests
         SET status = $1,
             cancellation_fee_pence = $2,
             staff_notes = $3,
             reviewed_by_user_id = $4,
             reviewed_at = NOW()
         WHERE id = $5
         RETURNING *`,
        [
          approve ? 'approved' : 'rejected',
          cancellationFeePence || 0,
          staffNotes || null,
          staffUser.id,
          id
        ]
      );

      if (res.rows.length === 0) {
        throw new NotFoundException(`Cancellation request '${id}' not found.`);
      }

      const r = res.rows[0];

      if (approve) {
        await client.query(
          `UPDATE bookings SET status = 'cancelled', updated_at = NOW() WHERE id = $1`,
          [r.booking_id]
        );
      }

      await client.query(
        `INSERT INTO audit_events (actor_user_id, actor_role, entity_type, entity_id, action, metadata)
         VALUES ($1, 'operations', 'cancellation_request', $2, 'review', $3)`,
        [staffUser.id, id, JSON.stringify({ status: r.status, cancellationFeePence })]
      );

      return {
        id: r.id,
        bookingId: r.booking_id,
        reason: r.reason,
        status: r.status,
        cancellationFeePence: r.cancellation_fee_pence,
        staffNotes: r.staff_notes,
        createdAt: r.created_at
      };
    });
    await this.notifyCustomerOfReview(result.bookingId, 'cancellation', approve, result.staffNotes, result.cancellationFeePence);
    return result;
  }

  /** Tells the customer (bell and push) how staff answered their request. Never throws. */
  private async notifyCustomerOfReview(bookingId: string, kind: 'cancellation' | 'change', approved: boolean, staffNotes?: string | null, feePence?: number) {
    try {
      const b = (await this.db.query(`SELECT customer_user_id, public_reference FROM bookings WHERE id = $1`, [bookingId])).rows[0];
      if (!b?.customer_user_id) return;
      const what = kind === 'cancellation' ? 'cancellation' : 'change';
      const title = approved ? `${what[0].toUpperCase()}${what.slice(1)} request approved` : `${what[0].toUpperCase()}${what.slice(1)} request declined`;
      const fee = approved && kind === 'cancellation' && feePence ? ` A cancellation fee of £${(feePence / 100).toFixed(2)} applies.` : '';
      const note = staffNotes ? ` Note from our team: ${String(staffNotes).slice(0, 200)}` : '';
      await this.notifications.createNotification({
        userId: b.customer_user_id,
        title,
        body: `Your ${what} request for ${b.public_reference} was ${approved ? 'approved' : 'declined'}.${fee}${note}`,
        category: 'booking_update',
        reference: b.public_reference,
        route: `/(customer)/trip/${b.public_reference}`
      });
    } catch {
      /* a notification must never undo the review */
    }
  }
}
