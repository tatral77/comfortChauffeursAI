import {
  Injectable,
  NotFoundException,
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Logger
} from '@nestjs/common';
import { DatabaseService } from '../database/database.service';
import * as crypto from 'crypto';
import {
  CreateComprehensiveBookingDto,
  SaveComprehensiveDraftDto,
  CreateItineraryQuoteDto,
  AcceptItineraryRevisionDto,
  SubmitVariationRequestDto,
  PartialCancellationDto
} from './dto/comprehensive.dto';

@Injectable()
export class ComprehensiveService {
  private readonly logger = new Logger(ComprehensiveService.name);

  constructor(private readonly db: DatabaseService) {}

  // 1. DRAFTS
  async saveDraft(userId: string | undefined, dto: SaveComprehensiveDraftDto) {
    let tokenHash: string | null = null;
    let rawToken: string | null = null;
    let tokenExpiresAt: string | null = null;

    if (!userId) {
      if (dto.guestRecoveryToken) {
        rawToken = dto.guestRecoveryToken;
        tokenHash = crypto.createHash('sha256').update(rawToken).digest('hex');
      } else {
        rawToken = crypto.randomBytes(32).toString('hex');
        tokenHash = crypto.createHash('sha256').update(rawToken).digest('hex');
      }
      tokenExpiresAt = new Date(Date.now() + 7 * 24 * 60 * 60 * 1000).toISOString(); // 7 days
    }

    let draftRes;
    if (userId) {
      // Check existing draft for user
      const existing = await this.db.query(
        `SELECT id FROM comprehensive_drafts WHERE user_id = $1 ORDER BY updated_at DESC LIMIT 1;`,
        [userId]
      );
      if (existing.rows.length > 0) {
        draftRes = await this.db.query(
          `UPDATE comprehensive_drafts
           SET draft_payload = $1, step_completed = $2, updated_at = NOW()
           WHERE id = $3
           RETURNING *;`,
          [JSON.stringify(dto.draftPayload), dto.stepCompleted, existing.rows[0].id]
        );
      } else {
        draftRes = await this.db.query(
          `INSERT INTO comprehensive_drafts (user_id, draft_payload, step_completed)
           VALUES ($1, $2, $3)
           RETURNING *;`,
          [userId, JSON.stringify(dto.draftPayload), dto.stepCompleted]
        );
      }
    } else {
      // Guest draft by recovery token
      const existing = await this.db.query(
        `SELECT id FROM comprehensive_drafts WHERE guest_recovery_token_hash = $1;`,
        [tokenHash]
      );
      if (existing.rows.length > 0) {
        draftRes = await this.db.query(
          `UPDATE comprehensive_drafts
           SET draft_payload = $1, step_completed = $2, token_expires_at = $3, updated_at = NOW()
           WHERE id = $4
           RETURNING *;`,
          [JSON.stringify(dto.draftPayload), dto.stepCompleted, tokenExpiresAt, existing.rows[0].id]
        );
      } else {
        draftRes = await this.db.query(
          `INSERT INTO comprehensive_drafts (guest_recovery_token_hash, token_expires_at, draft_payload, step_completed)
           VALUES ($1, $2, $3, $4)
           RETURNING *;`,
          [tokenHash, tokenExpiresAt, JSON.stringify(dto.draftPayload), dto.stepCompleted]
        );
      }
    }

    const row = draftRes.rows[0];
    return {
      draftId: row.id,
      stepCompleted: row.step_completed,
      guestRecoveryToken: rawToken || undefined,
      tokenExpiresAt: row.token_expires_at || undefined,
      updatedAt: row.updated_at
    };
  }

  async getDraft(userId: string | undefined, guestRecoveryToken?: string) {
    if (userId) {
      const res = await this.db.query(
        `SELECT * FROM comprehensive_drafts WHERE user_id = $1 ORDER BY updated_at DESC LIMIT 1;`,
        [userId]
      );
      if (res.rows.length === 0) {
        return null;
      }
      const r = res.rows[0];
      return {
        draftId: r.id,
        stepCompleted: r.step_completed,
        draftPayload: typeof r.draft_payload === 'string' ? JSON.parse(r.draft_payload) : r.draft_payload,
        updatedAt: r.updated_at
      };
    }

    if (guestRecoveryToken) {
      const hash = crypto.createHash('sha256').update(guestRecoveryToken).digest('hex');
      const res = await this.db.query(
        `SELECT * FROM comprehensive_drafts WHERE guest_recovery_token_hash = $1 AND (token_expires_at IS NULL OR token_expires_at > NOW());`,
        [hash]
      );
      if (res.rows.length === 0) {
        return null;
      }
      const r = res.rows[0];
      return {
        draftId: r.id,
        stepCompleted: r.step_completed,
        draftPayload: typeof r.draft_payload === 'string' ? JSON.parse(r.draft_payload) : r.draft_payload,
        tokenExpiresAt: r.token_expires_at,
        updatedAt: r.updated_at
      };
    }

    return null;
  }

  // 2. CREATE COMPREHENSIVE MULTI-VEHICLE BOOKING
  async createComprehensiveBooking(userId: string | undefined, dto: CreateComprehensiveBookingDto) {
    if (!dto.termsAccepted) {
      throw new BadRequestException('Terms and Conditions must be accepted');
    }

    if (!dto.jobs || dto.jobs.length === 0) {
      throw new BadRequestException('At least one vehicle requirement/job must be specified');
    }

    return this.db.transaction(async (client) => {
      // 1. Preload active vehicles for capacity and validity checks
      const vehRes = await client.query(`SELECT * FROM vehicles WHERE active = true;`);
      const vehicleMap = new Map<string, any>();
      for (const v of vehRes.rows) {
        vehicleMap.set(v.slug, v);
      }

      // 2. Validate every job independently
      for (const [idx, job] of dto.jobs.entries()) {
        const vehicle = vehicleMap.get(job.vehicleSlug);
        if (!vehicle) {
          throw new BadRequestException(`Job #${idx + 1}: Selected vehicle '${job.vehicleSlug}' is invalid or unlisted.`);
        }

        const maxCap = vehicle.verified_passenger_capacity || 3;
        if (job.passengers > maxCap) {
          throw new BadRequestException(
            `Job #${idx + 1}: Passenger count (${job.passengers}) exceeds vehicle capacity (${maxCap} for ${vehicle.display_name}).`
          );
        }

        const pickupDate = new Date(job.pickupAt);
        const dropoffDate = new Date(job.dropoffAt);
        if (isNaN(pickupDate.getTime()) || isNaN(dropoffDate.getTime())) {
          throw new BadRequestException(`Job #${idx + 1}: Invalid pickup or drop-off timestamp.`);
        }
        if (dropoffDate <= pickupDate) {
          throw new BadRequestException(`Job #${idx + 1}: Drop-off time must be strictly after pickup time.`);
        }

        // Validate per-leg simultaneous loads if present
        if (job.legs && job.legs.length > 0) {
          for (const [legIdx, leg] of job.legs.entries()) {
            let legSimultaneousCount = leg.passengerCount;
            if (leg.loads && leg.loads.length > 0) {
              const loadsSum = leg.loads.reduce((acc, ld) => acc + ld.passengerCount, 0);
              legSimultaneousCount = Math.max(legSimultaneousCount, loadsSum);
            }
            if (legSimultaneousCount > maxCap) {
              throw new BadRequestException(
                `Job #${idx + 1}, Leg #${legIdx + 1}: Simultaneous passenger load (${legSimultaneousCount}) exceeds vehicle capacity (${maxCap}).`
              );
            }
          }
        }
      }

      // 3. Generate Public Booking Reference
      const dateStr = new Date().toISOString().slice(0, 10).replace(/-/g, '');
      const randSuffix = crypto.randomBytes(2).toString('hex').toUpperCase();
      const publicReference = `CC-EVT-${dateStr}-${randSuffix}`;

      // 4. Create Parent Booking
      const bookingInsert = await client.query(
        `INSERT INTO bookings (
           public_reference, customer_user_id, booker_name, booker_email, booker_phone,
           status, terms_version, booking_type, itinerary_version, event_status
         )
         VALUES ($1, $2, $3, $4, $5, 'requested', '2026-v1', 'comprehensive', 1, 'in_review')
         RETURNING *;`,
        [
          publicReference,
          userId || null,
          dto.eventDetails.organiserName,
          dto.eventDetails.organiserEmail,
          dto.eventDetails.organiserPhone
        ]
      );
      const booking = bookingInsert.rows[0];

      // 5. Create Event Details
      await client.query(
        `INSERT INTO event_details (
           booking_id, event_name, event_type, organiser_name, organiser_email, organiser_phone,
           billing_party, start_date, end_date, planning_passenger_total, special_instructions,
           onsite_coordinator_name, onsite_coordinator_phone
         )
         VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13);`,
        [
          booking.id,
          dto.eventDetails.eventName,
          dto.eventDetails.eventType,
          dto.eventDetails.organiserName,
          dto.eventDetails.organiserEmail,
          dto.eventDetails.organiserPhone,
          dto.eventDetails.billingParty || null,
          dto.eventDetails.startDate,
          dto.eventDetails.endDate,
          dto.eventDetails.planningPassengerTotal,
          dto.eventDetails.specialInstructions || null,
          dto.eventDetails.onsiteCoordinatorName || null,
          dto.eventDetails.onsiteCoordinatorPhone || null
        ]
      );

      // 6. Create Continuity Groups
      const continuityMap = new Map<string, string>();
      if (dto.continuityGroups && dto.continuityGroups.length > 0) {
        for (const cg of dto.continuityGroups) {
          const cgRes = await client.query(
            `INSERT INTO continuity_groups (booking_id, group_name, required_continuity_type, notes)
             VALUES ($1, $2, $3, $4)
             RETURNING id;`,
            [booking.id, cg.groupName, cg.requiredContinuityType, cg.notes || null]
          );
          continuityMap.set(cg.groupName, cgRes.rows[0].id);
        }
      }

      // 7. Expand Every Job into an Individual Row (Independent Values)
      const createdJobs: any[] = [];
      for (const [idx, job] of dto.jobs.entries()) {
        const vehicle = vehicleMap.get(job.vehicleSlug);
        const continuityGroupId = job.continuityGroupName ? continuityMap.get(job.continuityGroupName) || null : null;

        const jobRes = await client.query(
          `INSERT INTO booking_jobs (
             booking_id, vehicle_id, service_type, pickup_address, dropoff_address,
             pickup_at, requested_dropoff_at, passengers, large_suitcases, cabin_bags,
             special_baggage, hourly_hours, job_type, continuity_group_id,
             job_sequence, day_number, lead_passenger_name, lead_passenger_phone,
             special_equipment, standby_duration_hours, service_status, assigned_status
           )
           VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13, $14, $15, $16, $17, $18, $19, $20, 'planned', 'unassigned')
           RETURNING *;`,
          [
            booking.id,
            vehicle.id,
            job.serviceType || 'hourly-hire',
            job.pickupAddress,
            job.dropoffAddress,
            job.pickupAt,
            job.dropoffAt,
            job.passengers,
            job.largeSuitcases,
            job.cabinBags,
            job.notes || null,
            job.standbyDurationHours ? Math.ceil(job.standbyDurationHours) : null,
            job.jobType || 'transfer',
            continuityGroupId,
            job.jobSequence || (idx + 1),
            job.dayNumber || 1,
            job.leadPassengerName || null,
            job.leadPassengerPhone || null,
            JSON.stringify(job.specialEquipment || []),
            job.standbyDurationHours || null
          ]
        );
        const createdJob = jobRes.rows[0];
        createdJobs.push(createdJob);

        // 8. Insert Journey Legs & Ordered Stops
        if (job.legs && job.legs.length > 0) {
          for (const leg of job.legs) {
            const legRes = await client.query(
              `INSERT INTO journey_legs (
                 job_id, leg_sequence, leg_title, leg_type, pickup_address,
                 pickup_at, dropoff_address, dropoff_at, passenger_count, notes
               )
               VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10)
               RETURNING id;`,
              [
                createdJob.id,
                leg.legSequence,
                leg.legTitle,
                leg.legType,
                leg.pickupAddress,
                leg.pickupAt,
                leg.dropoffAddress,
                leg.dropoffAt,
                leg.passengerCount,
                leg.notes || null
              ]
            );
            const legId = legRes.rows[0].id;

            if (leg.stops && leg.stops.length > 0) {
              for (const stop of leg.stops) {
                await client.query(
                  `INSERT INTO ordered_stops (
                     leg_id, stop_sequence, stop_address, expected_arrival,
                     expected_departure, waiting_time_minutes, stop_purpose, notes
                   )
                   VALUES ($1, $2, $3, $4, $5, $6, $7, $8);`,
                  [
                    legId,
                    stop.stopSequence,
                    stop.stopAddress,
                    stop.expectedArrival || null,
                    stop.expectedDeparture || null,
                    stop.waitingTimeMinutes || 0,
                    stop.stopPurpose || null,
                    stop.notes || null
                  ]
                );
              }
            }

            if (leg.loads && leg.loads.length > 0) {
              for (const ld of leg.loads) {
                await client.query(
                  `INSERT INTO leg_loads (
                     leg_id, group_identifier, passenger_count, luggage_count,
                     contact_name, contact_phone
                   )
                   VALUES ($1, $2, $3, $4, $5, $6);`,
                  [
                    legId,
                    ld.groupIdentifier,
                    ld.passengerCount,
                    ld.luggageCount || 0,
                    ld.contactName || null,
                    ld.contactPhone || null
                  ]
                );
              }
            }
          }
        }
      }

      // 9. Create Initial Itinerary Revision (Draft 1)
      const revRes = await client.query(
        `INSERT INTO itinerary_revisions (
           booking_id, revision_number, status, total_net_pence, discount_pence, tax_pence, total_gross_pence
         )
         VALUES ($1, 1, 'draft', 0, 0, 0, 0)
         RETURNING id;`,
        [booking.id]
      );
      const revisionId = revRes.rows[0].id;

      // Create line items for each job
      for (const [idx, job] of createdJobs.entries()) {
        await client.query(
          `INSERT INTO itinerary_items (
             revision_id, job_id, item_type, description, quantity, unit_price_pence, total_price_pence, final_price_pence
           )
           VALUES ($1, $2, 'vehicle_service', $3, 1, 0, 0, 0);`,
          [revisionId, job.id, `Vehicle Movement #${idx + 1}: ${job.pickup_address} to ${job.dropoff_address}`]
        );
      }

      return {
        bookingId: booking.id,
        reference: publicReference,
        itineraryVersion: 1,
        totalJobs: createdJobs.length,
        status: 'requested',
        message: 'Comprehensive multi-vehicle booking request received and scheduled for operational review.'
      };
    });
  }

  // 3. GET COMPREHENSIVE BOOKING DETAILS (With Strict Chauffeur/Provider Privacy)
  async getBookingDetails(user: any, referenceOrId: string) {
    const isUuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(referenceOrId);

    const bookingRes = await this.db.query(
      `SELECT b.*, e.event_name, e.event_type, e.organiser_name, e.organiser_email, e.organiser_phone,
              e.billing_party, e.start_date, e.end_date, e.planning_passenger_total, e.special_instructions,
              e.onsite_coordinator_name, e.onsite_coordinator_phone
       FROM bookings b
       LEFT JOIN event_details e ON e.booking_id = b.id
       WHERE ${isUuid ? 'b.id = $1' : 'b.public_reference = $1'};`,
      [referenceOrId]
    );

    if (bookingRes.rows.length === 0) {
      throw new NotFoundException('Comprehensive booking not found');
    }

    const booking = bookingRes.rows[0];
    const roles: string[] = user?.roles || [];
    const isAdminStaff = roles.some((r) => ['admin', 'operations', 'dispatcher', 'finance'].includes(r));
    const isCustomerOwner = booking.customer_user_id === user?.id;

    // Providers / External Chauffeurs:
    // Determine provider/chauffeur identity
    let providerId: string | null = null;
    let chauffeurId: string | null = null;

    if (!isAdminStaff && !isCustomerOwner && user?.id) {
      const provRes = await this.db.query(
        `SELECT pm.provider_id FROM provider_memberships pm
         WHERE pm.user_id = $1 AND pm.status = 'active';`,
        [user.id]
      );
      if (provRes.rows.length > 0) {
        providerId = provRes.rows[0].provider_id;
      }
      const chRes = await this.db.query(
        `SELECT id FROM chauffeurs WHERE user_id = $1;`,
        [user.id]
      );
      if (chRes.rows.length > 0) {
        chauffeurId = chRes.rows[0].id;
      }
    }

    // Access control:
    if (!isAdminStaff && !isCustomerOwner && !providerId && !chauffeurId) {
      throw new ForbiddenException('Access denied to this booking.');
    }

    // Fetch jobs for this booking
    let jobsQuery = `
      SELECT j.*, v.display_name as vehicle_name, v.category as vehicle_category, v.slug as vehicle_slug,
             cg.group_name as continuity_group_name,
             pv.registration_plate as assigned_vehicle_reg,
             c.callsign as assigned_chauffeur_callsign, c.full_name as assigned_chauffeur_name
      FROM booking_jobs j
      JOIN vehicles v ON v.id = j.vehicle_id
      LEFT JOIN continuity_groups cg ON cg.id = j.continuity_group_id
      LEFT JOIN physical_vehicles pv ON pv.id = j.assigned_vehicle_id
      LEFT JOIN chauffeurs c ON c.id = j.assigned_chauffeur_id
      WHERE j.booking_id = $1
    `;
    const params: any[] = [booking.id];

    // Privacy Isolation for External Providers & Chauffeurs:
    // External Chauffeur only sees jobs assigned to them
    // Provider Company only sees jobs assigned to their provider ID
    if (!isAdminStaff && !isCustomerOwner) {
      if (providerId) {
        jobsQuery += ` AND j.assigned_provider_id = $2`;
        params.push(providerId);
      } else if (chauffeurId) {
        jobsQuery += ` AND j.assigned_chauffeur_id = $2`;
        params.push(chauffeurId);
      }
    }

    jobsQuery += ` ORDER BY j.day_number ASC, j.job_sequence ASC;`;
    const jobsRes = await this.db.query(jobsQuery, params);

    if (!isAdminStaff && !isCustomerOwner && jobsRes.rows.length === 0) {
      throw new ForbiddenException('Access denied: You have no active assignments for this booking.');
    }

    // Fetch legs for these jobs
    const jobIds = jobsRes.rows.map((j) => j.id);
    let legs: any[] = [];
    if (jobIds.length > 0) {
      const legsRes = await this.db.query(
        `SELECT l.* FROM journey_legs l WHERE l.job_id = ANY($1) ORDER BY l.leg_sequence ASC;`,
        [jobIds]
      );
      legs = legsRes.rows;
    }

    // Fetch latest revisions
    const revRes = await this.db.query(
      `SELECT r.* FROM itinerary_revisions r WHERE r.booking_id = $1 ORDER BY r.revision_number DESC;`,
      [booking.id]
    );

    // Redaction for external providers & chauffeurs:
    // Never leak customer price, quotes, margins, or other providers' bids
    const isSupplierView = Boolean(providerId || chauffeurId);

    return {
      id: booking.id,
      reference: booking.public_reference,
      bookingType: booking.booking_type,
      itineraryVersion: booking.itinerary_version,
      status: booking.status,
      eventDetails: isSupplierView
        ? {
            eventName: booking.event_name,
            startDate: booking.start_date,
            endDate: booking.end_date,
            onsiteCoordinatorName: booking.onsite_coordinator_name,
            onsiteCoordinatorPhone: booking.onsite_coordinator_phone
          }
        : {
            eventName: booking.event_name,
            eventType: booking.event_type,
            organiserName: booking.organiser_name,
            organiserEmail: booking.organiser_email,
            organiserPhone: booking.organiser_phone,
            billingParty: booking.billing_party,
            startDate: booking.start_date,
            endDate: booking.end_date,
            planningPassengerTotal: booking.planning_passenger_total,
            specialInstructions: booking.special_instructions,
            onsiteCoordinatorName: booking.onsite_coordinator_name,
            onsiteCoordinatorPhone: booking.onsite_coordinator_phone
          },
      jobs: jobsRes.rows.map((j) => ({
        id: j.id,
        sequence: j.job_sequence,
        dayNumber: j.day_number,
        jobType: j.job_type,
        pickupAddress: j.pickup_address,
        dropoffAddress: j.dropoff_address,
        pickupAt: j.pickup_at,
        dropoffAt: j.requested_dropoff_at,
        passengers: j.passengers,
        largeSuitcases: j.large_suitcases,
        cabinBags: j.cabin_bags,
        leadPassengerName: j.lead_passenger_name,
        leadPassengerPhone: j.lead_passenger_phone,
        serviceStatus: j.service_status,
        assignedStatus: j.assigned_status,
        isCancelled: j.is_cancelled,
        cancellationReason: j.cancellation_reason,
        vehicle: {
          name: j.vehicle_name,
          category: j.vehicle_category,
          slug: j.vehicle_slug
        },
        continuityGroupName: j.continuity_group_name,
        legs: legs.filter((l) => l.job_id === j.id)
      })),
      revisions: isSupplierView ? [] : revRes.rows
    };
  }

  // 4. ISSUE ITINERARY QUOTE
  async issueItineraryQuote(adminId: string, bookingId: string, dto: CreateItineraryQuoteDto) {
    return this.db.transaction(async (client) => {
      // 1. Fetch current max revision number
      const revCountRes = await client.query(
        `SELECT COALESCE(MAX(revision_number), 0) as max_rev FROM itinerary_revisions WHERE booking_id = $1;`,
        [bookingId]
      );
      const nextRevNumber = Number(revCountRes.rows[0].max_rev) + 1;

      // 2. Mark any currently issued revisions as superseded
      await client.query(
        `UPDATE itinerary_revisions
         SET status = 'superseded'
         WHERE booking_id = $1 AND status = 'issued';`,
        [bookingId]
      );

      // 3. Compute totals and deterministic discount allocations
      const totalNetPence = dto.items.reduce((acc, it) => acc + (it.unitPricePence * it.quantity), 0);
      const discountPence = dto.discountPence || 0;
      const taxPence = dto.taxPence || 0;
      const totalGrossPence = Math.max(0, totalNetPence - discountPence + taxPence);

      const revRes = await client.query(
        `INSERT INTO itinerary_revisions (
           booking_id, revision_number, status, created_by, total_net_pence,
           discount_pence, tax_pence, total_gross_pence, terms_snapshot, issued_at
         )
         VALUES ($1, $2, 'issued', $3, $4, $5, $6, $7, $8, NOW())
         RETURNING *;`,
        [
          bookingId,
          nextRevNumber,
          adminId,
          totalNetPence,
          discountPence,
          taxPence,
          totalGrossPence,
          JSON.stringify(dto.termsSnapshot || {})
        ]
      );
      const revision = revRes.rows[0];

      // 4. Insert items with deterministic discount allocation
      const createdItems: any[] = [];
      for (const item of dto.items) {
        const itemGross = item.unitPricePence * item.quantity;
        // Pro-rata discount allocation
        const allocatedDiscount = totalNetPence > 0 ? Math.round((itemGross / totalNetPence) * discountPence) : 0;
        const finalPrice = Math.max(0, itemGross - allocatedDiscount);

        const itRes = await client.query(
          `INSERT INTO itinerary_items (
             revision_id, job_id, item_type, description, quantity,
             unit_price_pence, total_price_pence, allocated_discount_pence, final_price_pence
           )
           VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9)
           RETURNING *;`,
          [
            revision.id,
            item.jobId || null,
            item.itemType,
            item.description,
            item.quantity,
            item.unitPricePence,
            itemGross,
            allocatedDiscount,
            finalPrice
          ]
        );
        createdItems.push(itRes.rows[0]);
      }

      // Update booking status
      await client.query(
        `UPDATE bookings
         SET status = 'quoted', itinerary_version = $1, updated_at = NOW()
         WHERE id = $2;`,
        [nextRevNumber, bookingId]
      );

      return {
        ...revision,
        items: createdItems
      };
    });
  }

  // 5. ACCEPT ITINERARY REVISION (Optimistic Concurrency Control)
  async acceptItineraryRevision(userId: string, bookingId: string, dto: AcceptItineraryRevisionDto) {
    return this.db.transaction(async (client) => {
      // 1. Lock parent booking row FOR UPDATE to check optimistic itinerary version
      const bkRes = await client.query(
        `SELECT id, status, itinerary_version, customer_user_id FROM bookings WHERE id = $1 FOR UPDATE;`,
        [bookingId]
      );
      if (bkRes.rows.length === 0) {
        throw new NotFoundException('Booking not found');
      }
      const booking = bkRes.rows[0];

      // 2. Optimistic Concurrency Check: Verify requested revision matches active version
      if (booking.itinerary_version !== dto.expectedRevisionNumber) {
        throw new ConflictException(
          `Stale itinerary revision. The booking itinerary has been modified (current version: ${booking.itinerary_version}, your version: ${dto.expectedRevisionNumber}). Please review the revised quote.`
        );
      }

      // 3. Find target issued revision
      const revRes = await client.query(
        `SELECT * FROM itinerary_revisions WHERE booking_id = $1 AND revision_number = $2 FOR UPDATE;`,
        [bookingId, dto.expectedRevisionNumber]
      );
      if (revRes.rows.length === 0) {
        throw new NotFoundException(`Itinerary revision ${dto.expectedRevisionNumber} not found.`);
      }
      const revision = revRes.rows[0];

      if (revision.status === 'accepted') {
        return {
          bookingId,
          revisionNumber: revision.revision_number,
          status: 'confirmed',
          message: 'Itinerary was already accepted.'
        };
      }

      if (revision.status !== 'issued') {
        throw new ConflictException(`Revision cannot be accepted from '${revision.status}' status.`);
      }

      // 4. Update revision status to accepted
      await client.query(
        `UPDATE itinerary_revisions
         SET status = 'accepted', accepted_at = NOW(), accepted_by = $1
         WHERE id = $2;`,
        [userId, revision.id]
      );

      // 5. Transition booking to confirmed
      await client.query(
        `UPDATE bookings
         SET status = 'confirmed', updated_at = NOW()
         WHERE id = $1;`,
        [bookingId]
      );

      return {
        bookingId,
        revisionNumber: revision.revision_number,
        status: 'confirmed',
        totalGrossPence: revision.total_gross_pence,
        acceptedAt: new Date().toISOString()
      };
    });
  }

  // 6. SUBMIT VARIATION REQUEST
  async submitVariationRequest(userId: string, bookingId: string, dto: SubmitVariationRequestDto) {
    const revRes = await this.db.query(
      `SELECT id, status FROM itinerary_revisions WHERE id = $1 AND booking_id = $2;`,
      [dto.baseRevisionId, bookingId]
    );
    if (revRes.rows.length === 0) {
      throw new NotFoundException('Base itinerary revision not found');
    }

    const varRes = await this.db.query(
      `INSERT INTO variation_requests (
         booking_id, requested_by, base_revision_id, status, diff_summary, customer_reason
       )
       VALUES ($1, $2, $3, 'pending', $4, $5)
       RETURNING *;`,
      [
        bookingId,
        userId,
        dto.baseRevisionId,
        JSON.stringify(dto.diffSummary),
        dto.customerReason
      ]
    );

    return varRes.rows[0];
  }

  // 7. PARTIAL CANCELLATION (Cancel specific jobs while preserving remaining itinerary)
  async partialCancellation(userId: string, bookingId: string, dto: PartialCancellationDto) {
    return this.db.transaction(async (client) => {
      // 1. Lock booking FOR UPDATE
      const bkRes = await client.query(
        `SELECT id, status, customer_user_id FROM bookings WHERE id = $1 FOR UPDATE;`,
        [bookingId]
      );
      if (bkRes.rows.length === 0) {
        throw new NotFoundException('Booking not found');
      }

      // 2. Fetch all jobs for this booking
      const allJobsRes = await client.query(
        `SELECT * FROM booking_jobs WHERE booking_id = $1 FOR UPDATE;`,
        [bookingId]
      );
      const allJobs = allJobsRes.rows;

      const jobsToCancel = allJobs.filter((j) => dto.cancelledJobIds.includes(j.id));
      if (jobsToCancel.length === 0) {
        throw new BadRequestException('No matching jobs found to cancel.');
      }

      // Check if any job is already completed
      for (const j of jobsToCancel) {
        if (j.service_status === 'completed') {
          throw new BadRequestException(`Cannot cancel Job #${j.job_sequence}: Service is already completed.`);
        }
      }

      // 3. Mark selected jobs as cancelled
      for (const j of jobsToCancel) {
        await client.query(
          `UPDATE booking_jobs
           SET is_cancelled = true, cancellation_reason = $1, service_status = 'cancelled'
           WHERE id = $2;`,
          [dto.reason, j.id]
        );

        // Release any active assignment reservations for this job
        await client.query(
          `UPDATE resource_reservations SET status = 'released', updated_at = NOW() WHERE job_id = $1;`,
          [j.id]
        );
        await client.query(
          `UPDATE assignments SET status = 'released', released_at = NOW(), updated_at = NOW() WHERE job_id = $1 AND status = 'assigned';`,
          [j.id]
        );
      }

      // 4. Calculate Financial Allocations
      // Fetch latest accepted revision for pricing
      const latestAcceptedRev = await client.query(
        `SELECT r.* FROM itinerary_revisions r WHERE r.booking_id = $1 AND r.status = 'accepted' ORDER BY r.revision_number DESC LIMIT 1;`,
        [bookingId]
      );

      const originalTotalPence = latestAcceptedRev.rows.length > 0 ? Number(latestAcceptedRev.rows[0].total_gross_pence) : 0;
      const cancellationFeePence = dto.cancellationFeePence || 0;

      // Estimate cancelled share based on count of jobs
      const totalJobCount = allJobs.length;
      const cancelledCount = jobsToCancel.length;
      const perJobGross = totalJobCount > 0 ? Math.round(originalTotalPence / totalJobCount) : 0;
      const cancelledGross = perJobGross * cancelledCount;
      const refundCreditPence = Math.max(0, cancelledGross - cancellationFeePence);
      const revisedTotalPence = Math.max(0, originalTotalPence - refundCreditPence);

      // Record in partial_cancellations
      const pcRes = await client.query(
        `INSERT INTO partial_cancellations (
           booking_id, cancelled_job_ids, reason, cancelled_by, original_total_pence,
           cancellation_fee_pence, refund_credit_pence, revised_total_pence, supplier_impact_summary
         )
         VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9)
         RETURNING *;`,
        [
          bookingId,
          JSON.stringify(dto.cancelledJobIds),
          dto.reason,
          userId,
          originalTotalPence,
          cancellationFeePence,
          refundCreditPence,
          revisedTotalPence,
          JSON.stringify({ cancelledCount, remainingCount: totalJobCount - cancelledCount })
        ]
      );
      const partialCancellation = pcRes.rows[0];

      // Record charge allocations
      for (const j of jobsToCancel) {
        await client.query(
          `INSERT INTO charge_allocations (
             booking_id, job_id, partial_cancellation_id, allocation_type, amount_pence, description
           )
           VALUES ($1, $2, $3, 'cancellation_fee', $4, $5);`,
          [
            bookingId,
            j.id,
            partialCancellation.id,
            Math.round(cancellationFeePence / cancelledCount),
            `Cancellation fee for Job #${j.job_sequence} (${j.pickup_address} to ${j.dropoff_address})`
          ]
        );
      }

      // 5. Update Parent Booking Status
      // If ALL jobs cancelled -> 'cancelled'
      // If SOME jobs remaining -> 'partially_cancelled'
      const remainingActive = allJobs.filter((j) => !dto.cancelledJobIds.includes(j.id) && !j.is_cancelled);
      const parentStatus = remainingActive.length === 0 ? 'cancelled' : 'partially_cancelled';

      await client.query(
        `UPDATE bookings SET status = $1, updated_at = NOW() WHERE id = $2;`,
        [parentStatus, bookingId]
      );

      return {
        bookingId,
        cancelledJobIds: dto.cancelledJobIds,
        originalTotalPence,
        cancellationFeePence,
        refundCreditPence,
        revisedTotalPence,
        parentStatus
      };
    });
  }
}
