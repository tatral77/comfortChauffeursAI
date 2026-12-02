import {
  Injectable,
  NotFoundException,
  BadRequestException,
  ForbiddenException,
  Logger
} from '@nestjs/common';
import { DatabaseService } from '../database/database.service';
import { UserProfile } from '@comfort-chauffeurs/contracts';
import { SETTING_GROUPS, validateSettings } from './settings-schema';

@Injectable()
export class AdminService {
  private readonly logger = new Logger(AdminService.name);
  constructor(private readonly db: DatabaseService) {}

  /**
   * Deletes all bookings (and everything that hangs off them: quotes, invoices, payments, jobs, messages, requests, reviews),
   * enquiries, the email queue, and every account whose only role is customer. Staff, chauffeurs, fleet, settings and pages are kept.
   */
  async resetBookingAndCustomerData(confirm: string | undefined, actor: any) {
    if (process.env.NODE_ENV === 'production' && process.env.ALLOW_DATA_RESET !== 'true') {
      throw new ForbiddenException('Data reset is switched off on this server. Set ALLOW_DATA_RESET=true to allow it.');
    }
    if (confirm !== 'DELETE ALL DATA') {
      throw new BadRequestException('Type DELETE ALL DATA to confirm.');
    }
    const result = await this.db.transaction(async (client) => {
      const count = async (sql: string) => Number((await client.query(sql)).rows[0].n);
      const bookings = await count('SELECT COUNT(*) n FROM bookings');
      const customerIds = `SELECT p.id FROM profiles p WHERE EXISTS (SELECT 1 FROM role_memberships r WHERE r.user_id = p.id AND r.role = 'customer')
        AND NOT EXISTS (SELECT 1 FROM role_memberships r WHERE r.user_id = p.id AND r.role <> 'customer')`;
      const customers = await count(`SELECT COUNT(*) n FROM (${customerIds}) c`);
      await client.query('TRUNCATE bookings CASCADE');
      await client.query('DELETE FROM contact_enquiries');
      await client.query('DELETE FROM submission_idempotency');
      await client.query('DELETE FROM email_outbox');
      await client.query(`CREATE TEMP TABLE _reset_customers ON COMMIT DROP AS ${customerIds}`);
      // Anything else that still points at a customer account is detached (audit history keeps the row) or removed if it cannot be empty.
      const refs = await client.query(
        `SELECT c.conrelid::regclass::text AS tbl, a.attname AS col, a.attnotnull AS notnull
           FROM pg_constraint c JOIN pg_attribute a ON a.attrelid = c.conrelid AND a.attnum = c.conkey[1]
          WHERE c.contype = 'f' AND c.confrelid = 'profiles'::regclass AND array_length(c.conkey, 1) = 1
            AND c.confdeltype IN ('a', 'r') AND c.conrelid <> 'profiles'::regclass`
      );
      // Append-only history (audit trail, ledger) cannot be edited, so a customer named in it is anonymised instead of deleted.
      const APPEND_ONLY = new Set(['audit_events', 'journal_entries', 'journal_postings', 'review_moderation_events']);
      const kept: string[] = [];
      for (const r of refs.rows) {
        const tbl = r.tbl, col = `"${String(r.col).replace(/"/g, '')}"`;
        if (APPEND_ONLY.has(tbl.replace(/^public\./, ''))) {
          kept.push(`SELECT ${col} AS id FROM ${tbl} WHERE ${col} IS NOT NULL`);
        } else if (r.notnull) {
          await client.query(`DELETE FROM ${tbl} WHERE ${col} IN (SELECT id FROM _reset_customers)`);
        } else {
          await client.query(`UPDATE ${tbl} SET ${col} = NULL WHERE ${col} IN (SELECT id FROM _reset_customers)`);
        }
      }
      const keptSql = kept.length ? kept.join(' UNION ') : 'SELECT NULL::uuid AS id WHERE false';
      await client.query(`CREATE TEMP TABLE _reset_keep ON COMMIT DROP AS SELECT id FROM _reset_customers WHERE id IN (${keptSql})`);
      const anonymised = await count('SELECT COUNT(*) n FROM _reset_keep');
      await client.query('DELETE FROM profiles WHERE id IN (SELECT id FROM _reset_customers) AND id NOT IN (SELECT id FROM _reset_keep)');
      await client.query(
        `UPDATE profiles SET email = 'deleted-' || id || '@deleted.invalid', full_name = 'Deleted customer', phone = NULL,
                password_hash = 'x', status = 'suspended', token_version = token_version + 1, updated_at = NOW()
          WHERE id IN (SELECT id FROM _reset_keep)`
      );
      await client.query(`DELETE FROM role_memberships WHERE user_id IN (SELECT id FROM _reset_keep)`);
      return { bookings, customers, anonymised };
    });
    this.logger?.warn?.(`Data reset by ${actor?.email || actor?.sub || 'unknown'}: ${result.bookings} bookings, ${result.customers} customers`);
    return { success: true, ...result };
  }

  async getDashboardMetrics() {
    const [
      bCountRes,
      qCountRes,
      crCountRes,
      canCountRes,
      enqCountRes,
      recentBookingsRes
    ] = await Promise.all([
      this.db.query(`SELECT COUNT(*)::int as count FROM bookings`),
      this.db.query(`SELECT COUNT(*)::int as count FROM quote_versions WHERE status IN ('issued', 'draft')`),
      this.db.query(`SELECT COUNT(*)::int as count FROM change_requests WHERE status = 'pending'`),
      this.db.query(`SELECT COUNT(*)::int as count FROM cancellation_requests WHERE status = 'pending'`),
      this.db.query(`SELECT COUNT(*)::int as count FROM contact_enquiries WHERE status = 'received'`),
      this.db.query(
        `SELECT b.id, b.public_reference, b.booker_name, b.booker_email, b.status, b.created_at,
                j.pickup_address, j.dropoff_address, j.pickup_at, v.display_name as vehicle_name
         FROM bookings b
         LEFT JOIN LATERAL (
           SELECT * FROM booking_jobs x WHERE x.booking_id = b.id
           ORDER BY x.is_cancelled, x.job_sequence NULLS LAST, x.created_at LIMIT 1
         ) j ON TRUE
         LEFT JOIN vehicles v ON v.id = j.vehicle_id
         ORDER BY b.created_at DESC
         LIMIT 5`
      )
    ]);

    return {
      totalBookings: bCountRes.rows[0].count,
      activeQuotes: qCountRes.rows[0].count,
      pendingChangeRequests: crCountRes.rows[0].count,
      pendingCancellations: canCountRes.rows[0].count,
      newEnquiries: enqCountRes.rows[0].count,
      recentBookings: recentBookingsRes.rows.map((r) => ({
        id: r.id,
        publicReference: r.public_reference,
        bookerName: r.booker_name,
        bookerEmail: r.booker_email,
        status: r.status,
        pickupAddress: r.pickup_address,
        dropoffAddress: r.dropoff_address,
        pickupAt: r.pickup_at,
        vehicleName: r.vehicle_name,
        createdAt: r.created_at
      }))
    };
  }

  async getBookings(filters?: { status?: string; search?: string }) {
    let query = `
      SELECT b.id, b.public_reference, b.booking_type, b.customer_user_id, b.booker_name, b.booker_email,
             b.booker_phone, b.status, b.internal_notes, b.assigned_quote_version_id, b.created_at,
             j.id as job_id, j.service_type, j.pickup_address, j.dropoff_address,
             j.pickup_at, j.requested_dropoff_at, j.passengers, j.notes as job_notes,
             j.child_seats, j.airport_parking, j.airport_details,
             v.display_name as vehicle_name
      FROM bookings b
      LEFT JOIN LATERAL (
        SELECT * FROM booking_jobs x WHERE x.booking_id = b.id
        ORDER BY x.is_cancelled, x.job_sequence NULLS LAST, x.created_at LIMIT 1
      ) j ON TRUE
      LEFT JOIN vehicles v ON v.id = j.vehicle_id
      WHERE 1=1
    `;
    const params: any[] = [];

    if (filters?.status) {
      params.push(filters.status);
      query += ` AND b.status = $${params.length}`;
    }

    if (filters?.search) {
      params.push(`%${filters.search}%`);
      query += ` AND (b.public_reference ILIKE $${params.length} OR b.booker_name ILIKE $${params.length} OR b.booker_email ILIKE $${params.length})`;
    }

    query += ` ORDER BY b.created_at DESC`;

    const res = await this.db.query(query, params);

    return res.rows.map((r) => ({
      id: r.id,
      publicReference: r.public_reference,
      bookingType: r.booking_type,
      customerUserId: r.customer_user_id,
      bookerName: r.booker_name,
      bookerEmail: r.booker_email,
      bookerPhone: r.booker_phone,
      status: r.status,
      internalNotes: r.internal_notes,
      assignedQuoteVersionId: r.assigned_quote_version_id,
      createdAt: r.created_at,
      job: {
        id: r.job_id,
        serviceType: r.service_type,
        pickupAddress: r.pickup_address,
        dropoffAddress: r.dropoff_address,
        pickupAt: r.pickup_at,
        requestedDropoffAt: r.requested_dropoff_at,
        passengers: r.passengers,
        childSeats: r.child_seats ?? 0,
        airportParking: !!r.airport_parking,
        meetAndGreet: !!r.airport_details?.meetAndGreetRequested,
        vehicleName: r.vehicle_name,
        notes: r.job_notes
      }
    }));
  }

  async getBookingById(id: string) {
    const bRes = await this.db.query(
      `SELECT b.*, j.id as job_id, j.vehicle_id, j.service_type, j.pickup_address, j.dropoff_address,
              j.local_timezone, j.pickup_at, j.requested_dropoff_at, j.passengers, j.large_suitcases,
              j.cabin_bags, j.special_baggage, j.hourly_hours, j.notes as job_notes, j.airport_details, j.services, j.return_journey, j.return_address, j.return_at,
              j.child_seats, j.airport_parking, j.review_flags, v.verified_passenger_capacity AS vehicle_seats, v.display_name as vehicle_name, v.category as vehicle_category
       FROM bookings b
       LEFT JOIN booking_jobs j ON j.booking_id = b.id
       LEFT JOIN vehicles v ON v.id = j.vehicle_id
       WHERE b.id::text = $1 OR b.public_reference = $1`,
      [id]
    );

    if (bRes.rows.length === 0) {
      throw new NotFoundException(`Booking '${id}' was not found.`);
    }

    const b = bRes.rows[0];

    const [quotesRes, changesRes, cancRes, msgsRes] = await Promise.all([
      this.db.query(
        `SELECT id, version_number, status, total_pence, currency, issued_at, expires_at, created_at
         FROM quote_versions
         WHERE booking_id = $1
         ORDER BY version_number DESC`,
        [b.id]
      ),
      this.db.query(
        `SELECT * FROM change_requests WHERE booking_id = $1 ORDER BY created_at DESC`,
        [b.id]
      ),
      this.db.query(
        `SELECT * FROM cancellation_requests WHERE booking_id = $1 ORDER BY created_at DESC`,
        [b.id]
      ),
      this.db.query(
        `SELECT * FROM booking_messages WHERE booking_id = $1 ORDER BY created_at ASC`,
        [b.id]
      )
    ]);

    return {
      id: b.id,
      publicReference: b.public_reference,
      bookingType: b.booking_type,
      customerUserId: b.customer_user_id,
      bookerName: b.booker_name,
      bookerEmail: b.booker_email,
      bookerPhone: b.booker_phone,
      isPassengerBooker: b.is_passenger_booker,
      passengerName: b.passenger_name,
      passengerPhone: b.passenger_phone,
      status: b.status,
      internalNotes: b.internal_notes,
      assignedQuoteVersionId: b.assigned_quote_version_id,
      submittedAt: b.submitted_at,
      createdAt: b.created_at,
      job: {
        id: b.job_id,
        vehicleId: b.vehicle_id,
        vehicleName: b.vehicle_name,
        vehicleCategory: b.vehicle_category,
        vehicleSeats: b.vehicle_seats ?? null,
        serviceType: b.service_type,
        pickupAddress: b.pickup_address,
        dropoffAddress: b.dropoff_address,
        localTimezone: b.local_timezone,
        pickupAt: b.pickup_at,
        requestedDropoffAt: b.requested_dropoff_at,
        passengers: b.passengers,
        largeSuitcases: b.large_suitcases,
        cabinBags: b.cabin_bags,
        specialBaggage: b.special_baggage,
        hourlyHours: b.hourly_hours,
        notes: b.job_notes,
        airportDetails: b.airport_details,
        services: b.services || [],
        returnJourney: !!b.return_journey,
        returnAddress: b.return_address || null,
        returnAt: b.return_at || null,
        childSeats: b.child_seats ?? 0,
        airportParking: !!b.airport_parking,
        reviewFlags: b.review_flags
      },
      quotes: quotesRes.rows,
      changeRequests: changesRes.rows,
      cancellationRequests: cancRes.rows,
      messages: msgsRes.rows,
      timeline: await this.statusTimeline(b)
    };
  }

  /**
   * What happened to the job and when, oldest first: the request arriving, each assignment (assigned, acknowledged, declined, released)
   * and every status the chauffeur set on the trip (on the way, arrived, passenger on board, completed and so on).
   */
  private async statusTimeline(b: any) {
    type Item = { at: string; kind: string; label: string; detail: string | null; actor: string | null };
    const items: Item[] = [];
    const iso = (d: any) => (d ? new Date(d).toISOString() : null);
    if (b.submitted_at || b.created_at) items.push({ at: iso(b.submitted_at || b.created_at)!, kind: 'submitted', label: 'Booking request received', detail: null, actor: null });
    if (!b.job_id) return items;

    const who = (r: any) => [r.full_name || r.callsign, r.registration_plate ? `(${r.registration_plate})` : ''].filter(Boolean).join(' ') || 'the chauffeur';
    const [assignments, history] = await Promise.all([
      this.db.query(
        `SELECT a.id, a.assigned_at, a.acknowledged_at, a.declined_at, a.released_at, a.decline_reason, c.callsign, c.full_name, pv.registration_plate
           FROM assignments a LEFT JOIN chauffeurs c ON c.id = a.chauffeur_id LEFT JOIN physical_vehicles pv ON pv.id = a.vehicle_id
          WHERE a.job_id = $1`, [b.job_id]
      ),
      this.db.query(
        `SELECT h.assignment_id, h.new_status, h.occurred_at, h.reason, h.source, c.callsign, c.full_name
           FROM ride_status_history h LEFT JOIN chauffeurs c ON c.user_id = h.actor_user_id
          WHERE h.job_id = $1`, [b.job_id]
      )
    ]);

    const acknowledgedInHistory = new Set(history.rows.filter((h: any) => h.new_status === 'acknowledged').map((h: any) => h.assignment_id));
    for (const a of assignments.rows) {
      items.push({ at: iso(a.assigned_at)!, kind: 'assigned', label: `Assigned to ${who(a)}`, detail: null, actor: null });
      if (a.acknowledged_at && !acknowledgedInHistory.has(a.id)) items.push({ at: iso(a.acknowledged_at)!, kind: 'acknowledged', label: `${who(a)} acknowledged the assignment`, detail: null, actor: a.full_name || a.callsign || null });
      if (a.declined_at) items.push({ at: iso(a.declined_at)!, kind: 'declined', label: `${who(a)} declined the assignment`, detail: a.decline_reason || null, actor: a.full_name || a.callsign || null });
      if (a.released_at && !a.declined_at) items.push({ at: iso(a.released_at)!, kind: 'released', label: `Assignment of ${who(a)} released`, detail: null, actor: null });
    }

    const LABEL: Record<string, string> = {
      acknowledged: 'Chauffeur acknowledged the assignment', en_route: 'Chauffeur is on the way to the pickup', arrived: 'Chauffeur arrived at the pickup',
      passenger_onboard: 'Passenger on board', in_progress: 'Journey in progress', completed: 'Journey completed', no_show: 'Passenger did not show', incident: 'Incident reported'
    };
    for (const h of history.rows) {
      const label = LABEL[h.new_status] || String(h.new_status).replace(/_/g, ' ').replace(/^./, (c: string) => c.toUpperCase());
      items.push({ at: iso(h.occurred_at)!, kind: String(h.new_status), label, detail: h.reason || (h.source === 'admin_correction' ? 'Corrected by the office' : null), actor: h.full_name || h.callsign || null });
    }

    return items.sort((x, y) => new Date(x.at).getTime() - new Date(y.at).getTime());
  }

  async updateInternalNotes(id: string, internalNotes: string, user: UserProfile) {
    const res = await this.db.query(
      `UPDATE bookings
       SET internal_notes = $1, updated_at = NOW()
       WHERE id::text = $2 OR public_reference = $2
       RETURNING id, public_reference, internal_notes`,
      [internalNotes, id]
    );

    if (res.rows.length === 0) {
      throw new NotFoundException(`Booking '${id}' was not found.`);
    }

    const b = res.rows[0];

    await this.db.query(
      `INSERT INTO audit_events (actor_user_id, actor_role, entity_type, entity_id, action, metadata)
       VALUES ($1, 'operations', 'booking', $2, 'update_internal_notes', $3)`,
      [user.id, b.id, JSON.stringify({ publicReference: b.public_reference })]
    );

    return b;
  }

  async getEnquiries() {
    const res = await this.db.query(
      `SELECT id, reference, name, email, phone, subject, message, status, submitted_at, created_at
       FROM contact_enquiries
       ORDER BY submitted_at DESC`
    );

    return res.rows.map((r) => ({
      id: r.id,
      reference: r.reference,
      name: r.name,
      email: r.email,
      phone: r.phone,
      subject: r.subject,
      message: r.message, // Untruncated with Unicode line breaks preserved
      status: r.status,
      submittedAt: r.submitted_at,
      createdAt: r.created_at
    }));
  }

  async resendEnquiryOutbox(enquiryId: string, user: UserProfile) {
    const enqRes = await this.db.query(
      `SELECT * FROM contact_enquiries WHERE id::text = $1 OR reference = $1`,
      [enquiryId]
    );

    if (enqRes.rows.length === 0) {
      throw new NotFoundException(`Enquiry '${enquiryId}' not found.`);
    }

    const enq = enqRes.rows[0];
    const eventKey = `${enq.reference}-resend-${Date.now()}`;

    await this.db.query(
      `INSERT INTO email_outbox (
         event_key, associated_record_type, associated_record_id,
         template, recipient, reply_to, subject, payload, status
       )
       VALUES ($1, 'contact_enquiry', $2, 'contact_acknowledgement', $3, $4, $5, $6, 'pending')`,
      [
        eventKey,
        enq.id,
        enq.email,
        'concierge@comfortchauffeurs.com',
        `Comfort Chauffeurs: Enquiry Resend [${enq.reference}]`,
        JSON.stringify({
          reference: enq.reference,
          name: enq.name,
          email: enq.email,
          phone: enq.phone,
          subject: enq.subject,
          message: enq.message
        })
      ]
    );

    await this.db.query(
      `INSERT INTO audit_events (actor_user_id, actor_role, entity_type, entity_id, action, metadata)
       VALUES ($1, 'customer_support', 'contact_enquiry', $2, 'resend_acknowledgement', $3)`,
      [user.id, enq.id, JSON.stringify({ reference: enq.reference, eventKey })]
    );

    return { success: true, eventKey, message: 'Enquiry acknowledgement queued to email_outbox.' };
  }

  async getQuotes(filters?: { status?: string }) {
    let query = `
      SELECT q.id, q.booking_id, q.version_number, q.status, q.currency,
             q.subtotal_pence, q.vat_pence, q.total_pence, q.inclusions, q.exclusions,
             q.issued_at, q.expires_at, q.created_at, b.public_reference, b.booker_name, b.booker_email
      FROM quote_versions q
      JOIN bookings b ON b.id = q.booking_id
      WHERE 1=1
    `;
    const params: any[] = [];

    if (filters?.status) {
      params.push(filters.status);
      query += ` AND q.status = $${params.length}`;
    }

    query += ` ORDER BY q.created_at DESC`;

    const res = await this.db.query(query, params);
    return res.rows.map((r) => ({
      id: r.id,
      bookingId: r.booking_id,
      publicReference: r.public_reference,
      bookerName: r.booker_name,
      bookerEmail: r.booker_email,
      versionNumber: r.version_number,
      status: r.status,
      currency: r.currency,
      subtotalPence: r.subtotal_pence,
      vatPence: r.vat_pence,
      totalPence: r.total_pence,
      inclusions: r.inclusions,
      exclusions: r.exclusions,
      issuedAt: r.issued_at,
      expiresAt: r.expires_at,
      createdAt: r.created_at
    }));
  }

  async getAuditLogs(limit: number = 50) {
    const res = await this.db.query(
      `SELECT a.*, p.full_name as actor_name, p.email as actor_email
       FROM audit_events a
       LEFT JOIN profiles p ON p.id = a.actor_user_id
       ORDER BY a.created_at DESC
       LIMIT $1`,
      [limit]
    );

    return res.rows.map((r) => ({
      id: r.id,
      actorUserId: r.actor_user_id,
      actorName: r.actor_name,
      actorEmail: r.actor_email,
      actorRole: r.actor_role,
      entityType: r.entity_type,
      entityId: r.entity_id,
      action: r.action,
      previousState: r.previous_state,
      newState: r.new_state,
      metadata: r.metadata,
      createdAt: r.created_at
    }));
  }

  async getCustomers() {
    const res = await this.db.query(
      `SELECT p.id, p.email, p.full_name, p.phone, p.status, p.created_at,
              COUNT(b.id)::int as booking_count
       FROM profiles p
       JOIN role_memberships rm ON rm.user_id = p.id AND rm.role = 'customer'
       LEFT JOIN bookings b ON b.customer_user_id = p.id
       GROUP BY p.id, p.email, p.full_name, p.phone, p.status, p.created_at
       ORDER BY p.created_at DESC`
    );

    return res.rows.map((r) => ({
      id: r.id,
      email: r.email,
      fullName: r.full_name,
      phone: r.phone,
      status: r.status,
      bookingCount: r.booking_count,
      createdAt: r.created_at
    }));
  }

  async getSettings() {
    const res = await this.db.query(`SELECT key, value, updated_at FROM business_settings`);
    const settings: Record<string, any> = {};
    for (const row of res.rows) {
      settings[row.key] = row.value;
    }
    return settings;
  }

  /** Every setting an administrator can change, with its explanation, limits, default and current value. */
  async settingDefinitions() {
    const stored = await this.getSettings();
    return SETTING_GROUPS.map((g) => ({
      ...g,
      values: Object.fromEntries(g.fields.map((f) => [f.name, f.name in (stored[g.key] || {}) ? stored[g.key][f.name] : f.default]))
    }));
  }

  /** Only known settings, checked against their limits, merged into what is already stored, and audited with before and after. */
  async updateSetting(key: string, value: any, user: UserProfile) {
    const group = SETTING_GROUPS.find((g) => g.key === key);
    if (!group) throw new BadRequestException('That setting cannot be changed here.');
    if (!value || typeof value !== 'object' || Array.isArray(value)) throw new BadRequestException('Send the settings as an object.');
    const checked = validateSettings(group, value);
    if (checked.error) throw new BadRequestException(checked.error);
    const before = (await this.getSettings())[key] || {};
    const merged = { ...before, ...checked.value };
    await this.db.query(
      `INSERT INTO business_settings (key, value, updated_by_user_id, updated_at)
       VALUES ($1, $2, $3, NOW())
       ON CONFLICT (key) DO UPDATE
       SET value = EXCLUDED.value,
           updated_by_user_id = EXCLUDED.updated_by_user_id,
           updated_at = NOW()`,
      [key, JSON.stringify(merged), user.id]
    );

    await this.db.query(
      `INSERT INTO audit_events (actor_user_id, actor_role, entity_type, entity_id, action, previous_state, new_state, metadata)
       VALUES ($1, 'admin', 'business_settings', $2, 'update', $3, $4, $5)`,
      [user.id, key, JSON.stringify(before), JSON.stringify(merged), JSON.stringify({ changed: Object.keys(checked.value || {}) })]
    );

    return { key, value: merged };
  }
}
