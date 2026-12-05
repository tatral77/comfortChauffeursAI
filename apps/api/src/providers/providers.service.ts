import {
  Injectable,
  NotFoundException,
  ForbiddenException,
  BadRequestException,
  ConflictException,
  Logger
} from '@nestjs/common';
import { approximateLocation } from '../common/location';
import { DatabaseService } from '../database/database.service';
import { NotificationsService } from '../notifications/notifications.service';
import { documentGaps } from './partner-requirements';
import { PartnerGroupsService } from './partner-groups.service';
import { BUSINESS_INFO } from '@comfort-chauffeurs/contracts';
import {
  ApplyPartnerDto,
  ReviewApplicationDto,
  CreateOfferDto,
  DeclineOfferDto,
  AllocateResourcesDto,
  SubstituteResourcesDto,
  SubmitInvoiceDto,
  ReviewPayableDto,
  RecordSettlementDto,
  UpdateBankDetailsDto
} from './dto/provider.dto';

@Injectable()
export class ProvidersService {
  private readonly logger = new Logger(ProvidersService.name);

  constructor(
    private readonly db: DatabaseService,
    private readonly notifications: NotificationsService,
    private readonly groups: PartnerGroupsService
  ) {}

  // 1. PUBLIC / APPLICANT JOURNEY

  async applyPartner(userId: string, dto: ApplyPartnerDto) {
    const status = dto.isDraft ? 'draft' : 'submitted';
    const submittedAt = dto.isDraft ? null : new Date().toISOString();

    // Check existing application
    const existing = await this.db.query(
      `SELECT id, status FROM partner_applications WHERE user_id = $1 ORDER BY created_at DESC LIMIT 1;`,
      [userId]
    );

    if (existing.rows.length > 0 && existing.rows[0].status === 'draft') {
      const appId = existing.rows[0].id;
      const res = await this.db.query(
        `UPDATE partner_applications
         SET applicant_type = $1, status = $2, form_data = $3, submitted_at = $4, updated_at = NOW()
         WHERE id = $5
         RETURNING *;`,
        [dto.applicantType, status, JSON.stringify(dto), submittedAt, appId]
      );
      this.notifySubmitted(status);
      return res.rows[0];
    }

    const res = await this.db.query(
      `INSERT INTO partner_applications (user_id, applicant_type, status, form_data, submitted_at)
       VALUES ($1, $2, $3, $4, $5)
       RETURNING *;`,
      [userId, dto.applicantType, status, JSON.stringify(dto), submittedAt]
    );

    this.notifySubmitted(status);
    return res.rows[0];
  }

  private notifySubmitted(status: string) {
    if (status !== 'submitted') return;
    this.notifications
      .notifyRoles({ title: 'New partner application', body: 'A chauffeur or company has applied to work with us.', category: 'alert', route: '/(admin)/partners' })
      .catch(() => undefined);
  }

  async getMyApplications(userId: string) {
    const res = await this.db.query(
      `SELECT * FROM partner_applications WHERE user_id = $1 ORDER BY created_at DESC;`,
      [userId]
    );
    return res.rows;
  }

  async submitApplication(userId: string, applicationId: string) {
    const appRes = await this.db.query(
      `SELECT * FROM partner_applications WHERE id = $1 AND user_id = $2;`,
      [applicationId, userId]
    );
    if (appRes.rows.length === 0) {
      throw new NotFoundException('Application not found');
    }

    const app = appRes.rows[0];
    if (app.status === 'approved') {
      throw new BadRequestException('Application is already approved');
    }

    const res = await this.db.query(
      `UPDATE partner_applications
       SET status = 'submitted', submitted_at = NOW(), updated_at = NOW()
       WHERE id = $1
       RETURNING *;`,
      [applicationId]
    );
    // Staff are told when an applicant sends an application back in (for example after we asked for more information).
    const again = app.status !== 'draft' && app.status !== 'submitted';
    this.notifications
      .notifyRoles({
        title: again ? 'Partner application updated' : 'New partner application',
        body: again ? 'An applicant has sent their application back in for review.' : 'A chauffeur or company has applied to work with us.',
        category: 'alert',
        route: '/(admin)/partners'
      })
      .catch(() => undefined);
    return res.rows[0];
  }

  // 2. ADMIN APPLICATION REVIEW

  async getApplications(statusFilter?: string) {
    let query = `
      SELECT a.*, p.email as applicant_email, p.full_name as applicant_name, p.phone as applicant_phone
      FROM partner_applications a
      JOIN profiles p ON a.user_id = p.id
    `;
    const params: any[] = [];
    if (statusFilter) {
      query += ` WHERE a.status = $1`;
      params.push(statusFilter);
    }
    query += ` ORDER BY a.created_at DESC;`;

    const res = await this.db.query(query, params);
    return res.rows;
  }

  async getApplicationById(applicationId: string) {
    const appRes = await this.db.query(
      `SELECT a.*, p.email as applicant_email, p.full_name as applicant_name, p.phone as applicant_phone
       FROM partner_applications a
       JOIN profiles p ON a.user_id = p.id
       WHERE a.id = $1;`,
      [applicationId]
    );
    if (appRes.rows.length === 0) {
      throw new NotFoundException('Application not found');
    }

    const reviewsRes = await this.db.query(
      `SELECT r.*, p.full_name as reviewer_name
       FROM application_reviews r
       JOIN profiles p ON r.reviewer_id = p.id
       WHERE r.application_id = $1
       ORDER BY r.created_at DESC;`,
      [applicationId]
    );

    return {
      application: appRes.rows[0],
      reviews: reviewsRes.rows
    };
  }

  async reviewApplication(reviewerId: string, applicationId: string, dto: ReviewApplicationDto) {
    return this.db.transaction(async (client) => {
      const appRes = await client.query(
        `SELECT * FROM partner_applications WHERE id = $1 FOR UPDATE;`,
        [applicationId]
      );
      if (appRes.rows.length === 0) {
        throw new NotFoundException('Application not found');
      }

      const app = appRes.rows[0];
      const previousStatus = app.status;
      let newStatus: string;
      let createdProviderId: string | null = null;

      if (dto.action === 'approve') {
        newStatus = 'approved';

        const formData = typeof app.form_data === 'string' ? JSON.parse(app.form_data) : app.form_data || {};
        const businessName = formData.businessName || formData.contactName || 'Approved Partner';
        const contactEmail = formData.contactEmail || 'partner@example.com';
        const contactPhone = formData.contactPhone || '02079460000';
        const addressLine1 = formData.addressLine1 || 'London HQ';
        const city = formData.city || 'London';
        const postcode = formData.postcode || 'SW1A 1AA';

        // 1. Create Provider
        const provRes = await client.query(
          `INSERT INTO providers (
             type, business_name, trading_name, company_number, vat_number,
             contact_name, contact_email, contact_phone, address_line1, address_line2,
             city, postcode, tfl_operator_licence_number, tfl_operator_licence_expiry,
             status
           )
           VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13, $14, 'active')
           RETURNING id;`,
          [
            app.applicant_type,
            businessName,
            formData.tradingName || null,
            formData.companyNumber || null,
            formData.vatNumber || null,
            formData.contactName || businessName,
            contactEmail,
            contactPhone,
            addressLine1,
            formData.addressLine2 || null,
            city,
            postcode,
            formData.tflOperatorLicenceNumber || null,
            formData.tflOperatorLicenceExpiry || null
          ]
        );
        createdProviderId = provRes.rows[0].id;

        // 2. Create Provider Membership
        const membershipRole = app.applicant_type === 'company' ? 'coordinator' : 'driver';
        await client.query(
          `INSERT INTO provider_memberships (provider_id, user_id, role, status)
           VALUES ($1, $2, $3, 'active')
           ON CONFLICT (provider_id, user_id, role) DO UPDATE SET status = 'active';`,
          [createdProviderId, app.user_id, membershipRole]
        );

        // 3. Update User Roles
        const appRole = app.applicant_type === 'company' ? 'partner_company_coordinator' : 'external_chauffeur';
        await client.query(
          `INSERT INTO role_memberships (user_id, role)
           VALUES ($1, $2)
           ON CONFLICT (user_id, role) DO NOTHING;`,
          [app.user_id, appRole]
        );

        // 3b. Documents uploaded while applying now belong to the new provider
        await client.query(
          `UPDATE compliance_documents SET provider_id = $1, updated_at = NOW() WHERE application_id = $2;`,
          [createdProviderId, applicationId]
        );

        // 4. Update Partner Application with Provider ID
        await client.query(
          `UPDATE partner_applications
           SET status = $1, provider_id = $2, reviewed_at = NOW(), reviewed_by = $3, updated_at = NOW()
           WHERE id = $4;`,
          [newStatus, createdProviderId, reviewerId, applicationId]
        );
      } else if (dto.action === 'request_information') {
        newStatus = 'information_required';
        await client.query(
          `UPDATE partner_applications
           SET status = $1, information_request_notes = $2, reviewed_at = NOW(), reviewed_by = $3, updated_at = NOW()
           WHERE id = $4;`,
          [newStatus, dto.notes || 'Additional information required', reviewerId, applicationId]
        );
      } else {
        newStatus = 'rejected';
        await client.query(
          `UPDATE partner_applications
           SET status = $1, rejection_reason = $2, reviewed_at = NOW(), reviewed_by = $3, updated_at = NOW()
           WHERE id = $4;`,
          [newStatus, dto.rejectionReason || dto.notes || 'Application criteria not met', reviewerId, applicationId]
        );
      }

      // Record Review Event
      await client.query(
        `INSERT INTO application_reviews (application_id, reviewer_id, previous_status, new_status, decision_notes)
         VALUES ($1, $2, $3, $4, $5);`,
        [applicationId, reviewerId, previousStatus, newStatus, dto.notes || dto.rejectionReason || 'Review decision recorded']
      );

      return {
        applicationId,
        status: newStatus,
        providerId: createdProviderId,
        _decision: { userId: app.user_id, applicantType: app.applicant_type, formData: typeof app.form_data === 'string' ? JSON.parse(app.form_data) : app.form_data || {}, notes: dto.notes || dto.rejectionReason || '' }
      };
    }).then((result: any) => {
      // Told after the decision is saved, so a failed email never undoes it.
      const { _decision, ...clean } = result;
      this.notifyApplicantOfDecision(applicationId, clean.status, _decision).catch(() => undefined);
      return clean;
    });
  }

  /** In-app notice and email to the applicant for approve, reject and "more information": one email per decision. */
  private async notifyApplicantOfDecision(
    applicationId: string,
    status: string,
    d: { userId: string; applicantType: string; formData: any; notes: string }
  ) {
    const user = (await this.db.query(`SELECT email, full_name FROM profiles WHERE id = $1`, [d.userId])).rows[0];
    if (!user) return;
    const web = process.env.WEB_BASE_URL || 'https://comfortchauffeur.com';
    const isCompany = d.applicantType === 'company';
    const consolePath = isCompany ? '/partner-company/dashboard' : '/external-chauffeur/dashboard';
    const name = String(d.formData?.contactName || user.full_name || '').trim().split(/\s+/)[0] || 'there';
    const note = String(d.notes || '').trim();
    const ref = applicationId.slice(0, 8);

    let subject = '';
    let heading = '';
    let badge = 'Partner application';
    let text = '';
    let ctaLabel = '';
    let ctaUrl = '';
    let title = '';
    let body = '';
    let route: string | undefined;

    if (status === 'approved') {
      title = 'Your application is approved';
      body = 'Welcome to Comfort Chauffeurs. Sign in to add your vehicle details.';
      subject = 'Welcome to Comfort Chauffeurs: your application is approved';
      heading = 'Your application is approved';
      badge = 'Accepted';
      ctaLabel = 'Log in to your console';
      ctaUrl = `${web}/auth/login?redirect=${encodeURIComponent(consolePath)}`;
      route = isCompany ? '/(partner-company)' : '/(external-chauffeur)';
      text = `Dear ${name},

We are pleased to tell you that your application to work with Comfort Chauffeurs has been approved. Welcome to the network.

What to do next:
1. Log in to your console: ${ctaUrl}
2. Add your vehicle details: type, make, model, registration, MOT, insurance and PHV licence dates, with the supporting documents.
3. Our team will check them. Once your vehicle is approved you become eligible to join our supplier groups and receive job opportunities.

If anything is unclear, call us on ${BUSINESS_INFO.phone} or reply to this email.

Warm regards,
Comfort Chauffeurs Operations`;
    } else if (status === 'information_required') {
      title = 'We need more information';
      body = note ? `${note}`.slice(0, 200) : 'Please review your application and send us the details we asked for.';
      subject = 'Comfort Chauffeurs: we need a little more information';
      heading = 'We need more information';
      badge = 'Action needed';
      ctaLabel = 'Update your application';
      ctaUrl = `${web}/work-with-us`;
      text = `Dear ${name},

Thank you for applying to work with Comfort Chauffeurs. Before we can decide, we need a little more information:

${note || 'Please check your application and documents and send us anything that is missing.'}

You can update your application here: ${ctaUrl}

Warm regards,
Comfort Chauffeurs Operations`;
    } else if (status === 'rejected') {
      title = 'Update on your application';
      body = 'We are sorry: we cannot take your application forward at this time.';
      subject = 'Comfort Chauffeurs: an update on your application';
      heading = 'An update on your application';
      badge = 'Decision';
      text = `Dear ${name},

Thank you for your interest in working with Comfort Chauffeurs and for the time you took to apply.

After reviewing your application we are not able to take it forward at this time.${note ? `\n\nReviewer's note: ${note}` : ''}

You are welcome to apply again in future if your circumstances change.

Warm regards,
Comfort Chauffeurs Operations`;
    } else {
      return;
    }

    await this.notifications.createNotification({ userId: d.userId, title, body, category: 'booking_update', reference: ref, route, data: { applicationId, decision: status } });
    await this.notifications.queueEmail({
      eventKey: `partner-decision-${applicationId}-${status}-${Date.now().toString(36)}`,
      recordType: 'partner_application',
      recordId: applicationId,
      template: 'partner_decision',
      to: user.email,
      subject,
      payload: { type: 'partner_decision', reference: ref, heading, badge, ctaLabel, ctaUrl, rawContent: text, plainText: text }
    });
  }

  // 3. PROVIDER IDENTITY & MEMBERSHIP CONTEXT

  async getProviderForUser(userId: string): Promise<{ providerId: string; providerType: string; role: string }> {
    const res = await this.db.query(
      `SELECT pm.provider_id, pm.role, p.type as provider_type, p.status as provider_status
       FROM provider_memberships pm
       JOIN providers p ON pm.provider_id = p.id
       WHERE pm.user_id = $1 AND pm.status = 'active'
       LIMIT 1;`,
      [userId]
    );

    if (res.rows.length === 0) {
      throw new ForbiddenException('Access denied. No active approved provider membership found for this user.');
    }

    const record = res.rows[0];
    if (record.provider_status !== 'active') {
      throw new ForbiddenException(`Provider account is ${record.provider_status}. Operations access blocked.`);
    }

    return {
      providerId: record.provider_id,
      providerType: record.provider_type,
      role: record.role
    };
  }

  /**
   * Fleet, driver and named-resource management belongs to the coordinator of an external COMPANY. A freelance chauffeur
   * (even with an approved account) and a company's ordinary drivers cannot do it.
   */
  async requireCompanyCoordinator(userId: string): Promise<{ providerId: string; providerType: string; role: string }> {
    const p = await this.getProviderForUser(userId);
    if (p.providerType !== 'company' || p.role !== 'coordinator') {
      throw new ForbiddenException('Only the coordinator of an external company can manage its drivers, vehicles and job allocations.');
    }
    return p;
  }

  // 4. COMPLIANCE DOCUMENTS: see DocumentsService (secure storage, scanning, signed downloads)

  // 5. OFFERS & CONCURRENCY-SAFE ATOMIC ACCEPTANCE

  async broadcastOffers(adminId: string, jobId: string, dto: CreateOfferDto) {
    const jobRes = await this.db.query(
      `SELECT j.*, b.status as booking_status, v.category as vehicle_category, v.display_name as vehicle_name
       FROM booking_jobs j
       JOIN bookings b ON j.booking_id = b.id
       JOIN vehicles v ON j.vehicle_id = v.id
       WHERE j.id = $1;`,
      [jobId]
    );
    if (jobRes.rows.length === 0) {
      throw new NotFoundException('Job not found');
    }
    const job = jobRes.rows[0];

    const expiresInMinutes = dto.expiresInMinutes || 120;
    const expiresAt = new Date(Date.now() + expiresInMinutes * 60 * 1000).toISOString();

    // Snapshot terms WITHOUT leaking customer selling price or customer contact details!
    const termsSnapshot = {
      serviceType: job.service_type,
      // Approximate areas only until the job is awarded: suppliers must not see a private street address beforehand.
      pickupAddress: approximateLocation(job.pickup_address),
      dropoffAddress: approximateLocation(job.dropoff_address),
      pickupAt: job.pickup_at,
      requestedDropoffAt: job.requested_dropoff_at,
      passengers: job.passengers,
      vehicleCategory: job.vehicle_category,
      vehicleName: job.vehicle_name,
      hourlyHours: job.hourly_hours,
      ...(dto.termsSnapshot || {})
    };

    const createdOffers: any[] = [];

    for (const providerId of dto.providerIds) {
      // Compliance check: check provider status
      const provRes = await this.db.query(
        `SELECT status FROM providers WHERE id = $1;`,
        [providerId]
      );
      if (provRes.rows.length === 0 || provRes.rows[0].status !== 'active') {
        this.logger.warn(`Skipping offer creation for provider ${providerId}: Provider status is not active.`);
        continue;
      }

      // Check if provider has expired compliance documents
      const expiredDocsRes = await this.db.query(
        `SELECT id FROM compliance_documents
         WHERE provider_id = $1 AND expiry_date < CURRENT_DATE AND status = 'approved';`,
        [providerId]
      );
      if (expiredDocsRes.rows.length > 0) {
        this.logger.warn(`Skipping offer creation for provider ${providerId}: Provider has expired compliance documents.`);
        continue;
      }

      const offerRes = await this.db.query(
        `INSERT INTO offers (
           job_id, provider_id, supplier_fee_pence, currency, status, expires_at, terms_snapshot
         )
         VALUES ($1, $2, $3, $4, 'pending', $5, $6)
         ON CONFLICT (job_id, provider_id) DO UPDATE
         SET supplier_fee_pence = $3, status = 'pending', expires_at = $5, terms_snapshot = $6, updated_at = NOW()
         RETURNING *;`,
        [jobId, providerId, dto.supplierFeePence, dto.currency || 'GBP', expiresAt, JSON.stringify(termsSnapshot)]
      );

      const offer = offerRes.rows[0];
      createdOffers.push(offer);

      await this.db.query(
        `INSERT INTO offer_events (offer_id, actor_id, event_type, details)
         VALUES ($1, $2, 'broadcasted', $3);`,
        [offer.id, adminId, JSON.stringify({ supplierFeePence: dto.supplierFeePence, expiresAt })]
      );
    }

    return {
      jobId,
      offersCreated: createdOffers.length,
      offers: createdOffers
    };
  }

  async getMyOffers(userId: string) {
    const { providerId } = await this.getProviderForUser(userId);

    const res = await this.db.query(
      `SELECT o.id, o.job_id, o.provider_id, o.supplier_fee_pence, o.currency, o.status,
              o.expires_at, o.accepted_at, o.terms_snapshot, o.created_at
       FROM offers o
       WHERE o.provider_id = $1 AND o.status IN ('pending', 'accepted', 'declined', 'withdrawn')
       ORDER BY o.created_at DESC;`,
      [providerId]
    );

    // Strictly redact customer financial details and competitor fees
    return res.rows.map((row) => ({
      id: row.id,
      jobId: row.job_id,
      supplierFeePence: row.supplier_fee_pence,
      currency: row.currency,
      status: row.status,
      expiresAt: row.expires_at,
      acceptedAt: row.accepted_at,
      termsSnapshot: typeof row.terms_snapshot === 'string' ? JSON.parse(row.terms_snapshot) : row.terms_snapshot,
      createdAt: row.created_at
    }));
  }

  async acceptOffer(userId: string, offerId: string) {
    const { providerId, providerType } = await this.getProviderForUser(userId);

    return this.db.transaction(async (client) => {
      // 1. Fetch offer metadata without row lock to obtain job_id
      const initialOfferRes = await client.query(
        `SELECT id, job_id, provider_id, status, expires_at, supplier_fee_pence FROM offers WHERE id = $1;`,
        [offerId]
      );
      if (initialOfferRes.rows.length === 0) {
        throw new NotFoundException('Offer not found');
      }

      const rawOffer = initialOfferRes.rows[0];

      // Provider boundary check: ensure offer belongs to the calling provider
      if (rawOffer.provider_id !== providerId) {
        throw new ForbiddenException('Provider boundary isolation: Cannot accept an offer belonging to another provider.');
      }

      // Idempotency: If already accepted by this provider, return success
      if (rawOffer.status === 'accepted') {
        return {
          offerId: rawOffer.id,
          jobId: rawOffer.job_id,
          status: 'accepted',
          message: 'Offer was already accepted by your organization.'
        };
      }

      // Check if offer expired
      if (new Date(rawOffer.expires_at).getTime() < Date.now()) {
        await client.query(`UPDATE offers SET status = 'expired', updated_at = NOW() WHERE id = $1;`, [offerId]);
        throw new BadRequestException('Offer has expired');
      }

      // Check if offer is still pending
      if (rawOffer.status !== 'pending') {
        throw new ConflictException(`Offer is no longer available (current status: ${rawOffer.status})`);
      }

      // 2. Lock the parent job row FIRST to serialize concurrent acceptances for this job
      const jobRes = await client.query(
        `SELECT id, assigned_provider_id, provider_commitment_status FROM booking_jobs WHERE id = $1 FOR UPDATE;`,
        [rawOffer.job_id]
      );
      if (jobRes.rows.length === 0) {
        throw new NotFoundException('Associated job not found');
      }

      const job = jobRes.rows[0];

      // If job already assigned to another provider, withdraw this offer and return 409 Conflict
      if (job.assigned_provider_id && job.assigned_provider_id !== providerId) {
        await client.query(`UPDATE offers SET status = 'withdrawn', updated_at = NOW() WHERE id = $1;`, [offerId]);
        throw new ConflictException('This job has already been accepted by another provider.');
      }

      // 3. Now lock the winning offer row
      const offerRes = await client.query(
        `SELECT * FROM offers WHERE id = $1 FOR UPDATE;`,
        [offerId]
      );
      const offer = offerRes.rows[0];
      if (offer.status !== 'pending') {
        throw new ConflictException(`Offer is no longer available (current status: ${offer.status})`);
      }

      // 3. Verify compliance of the provider
      const expiredDocsRes = await client.query(
        `SELECT id FROM compliance_documents
         WHERE provider_id = $1 AND expiry_date < CURRENT_DATE AND status = 'approved';`,
        [providerId]
      );
      if (expiredDocsRes.rows.length > 0) {
        throw new BadRequestException('Provider compliance check failed: One or more compliance documents have expired.');
      }

      // 4. Update the winning offer to accepted
      await client.query(
        `UPDATE offers
         SET status = 'accepted', accepted_at = NOW(), accepted_by = $1, updated_at = NOW()
         WHERE id = $2;`,
        [userId, offerId]
      );

      // 5. Update Job Commitment
      // If company: awaiting_named_resources until coordinator assigns approved named resources
      // If independent chauffeur: resources_allocated
      const commitmentStatus = providerType === 'company' ? 'awaiting_named_resources' : 'resources_allocated';

      await client.query(
        `UPDATE booking_jobs
         SET assigned_provider_id = $1, provider_commitment_status = $2, accepted_offer_id = $3
         WHERE id = $4;`,
        [providerId, commitmentStatus, offerId, offer.job_id]
      );

      // 6. Record initial Payable Allocation in pending_review
      await client.query(
        `INSERT INTO payable_allocations (provider_id, job_id, amount_pence, status)
         VALUES ($1, $2, $3, 'pending_review')
         ON CONFLICT DO NOTHING;`,
        [providerId, offer.job_id, offer.supplier_fee_pence]
      );

      // 7. Concurrency Safety: Atomically withdraw all competing pending offers for this job
      await client.query(
        `UPDATE offers
         SET status = 'withdrawn', updated_at = NOW()
         WHERE job_id = $1 AND id != $2 AND status = 'pending';`,
        [offer.job_id, offerId]
      );

      // 8. Log offer event
      await client.query(
        `INSERT INTO offer_events (offer_id, actor_id, event_type, details)
         VALUES ($1, $2, 'accepted', $3);`,
        [offerId, userId, JSON.stringify({ commitmentStatus, supplierFeePence: offer.supplier_fee_pence })]
      );

      return {
        offerId,
        jobId: offer.job_id,
        status: 'accepted',
        commitmentStatus,
        supplierFeePence: offer.supplier_fee_pence
      };
    });
  }

  async declineOffer(userId: string, offerId: string, dto: DeclineOfferDto) {
    const { providerId } = await this.getProviderForUser(userId);

    const offerRes = await this.db.query(
      `SELECT * FROM offers WHERE id = $1 AND provider_id = $2;`,
      [offerId, providerId]
    );
    if (offerRes.rows.length === 0) {
      throw new NotFoundException('Offer not found');
    }

    const offer = offerRes.rows[0];
    if (offer.status !== 'pending') {
      throw new BadRequestException(`Cannot decline offer in '${offer.status}' status`);
    }

    const res = await this.db.query(
      `UPDATE offers
       SET status = 'declined', decline_reason = $1, updated_at = NOW()
       WHERE id = $2
       RETURNING *;`,
      [dto.reason || 'Provider declined', offerId]
    );

    await this.db.query(
      `INSERT INTO offer_events (offer_id, actor_id, event_type, details)
       VALUES ($1, $2, 'declined', $3);`,
      [offerId, userId, JSON.stringify({ reason: dto.reason })]
    );

    return res.rows[0];
  }

  // 6. EXTERNAL JOBS & PHYSICAL RESOURCE ALLOCATION

  async getExternalJobs(userId: string) {
    const { providerId } = await this.getProviderForUser(userId);

    const res = await this.db.query(
      `SELECT j.id, j.booking_id, j.service_type, j.pickup_address, j.dropoff_address,
              j.pickup_at, j.requested_dropoff_at, j.passengers, j.large_suitcases, j.cabin_bags,
              j.provider_commitment_status, j.service_status, j.nomination_due_at, j.agreed_supplier_price_pence,
              j.is_cancelled, ch.callsign AS driver_callsign, pv.registration_plate AS vehicle_registration,
              b.booker_name, b.booker_phone, b.is_passenger_booker, b.passenger_name, b.passenger_phone,
              v.category as vehicle_category, v.display_name as vehicle_name,
              o.supplier_fee_pence
       FROM booking_jobs j
       JOIN bookings b ON j.booking_id = b.id
       JOIN vehicles v ON j.vehicle_id = v.id
       LEFT JOIN offers o ON j.accepted_offer_id = o.id
       LEFT JOIN chauffeurs ch ON ch.id = j.assigned_chauffeur_id
       LEFT JOIN physical_vehicles pv ON pv.id = j.assigned_vehicle_id
       WHERE j.assigned_provider_id = $1
       ORDER BY j.pickup_at ASC;`,
      [providerId]
    );

    // Strictly redact customer selling prices, quote lines, and totals
    return res.rows.map((row) => ({
      id: row.id,
      bookingId: row.booking_id,
      serviceType: row.service_type,
      pickupAddress: row.pickup_address,
      dropoffAddress: row.dropoff_address,
      pickupAt: row.pickup_at,
      requestedDropoffAt: row.requested_dropoff_at,
      passengers: row.passengers,
      largeSuitcases: row.large_suitcases,
      cabinBags: row.cabin_bags,
      commitmentStatus: row.provider_commitment_status,
      passengerDetails: {
        name: row.is_passenger_booker ? row.booker_name : (row.passenger_name || row.booker_name),
        phone: row.is_passenger_booker ? row.booker_phone : (row.passenger_phone || row.booker_phone)
      },
      vehicleCategory: row.vehicle_category,
      vehicleName: row.vehicle_name,
      agreedSupplierFeePence: row.agreed_supplier_price_pence ?? row.supplier_fee_pence,
      rideStatus: row.service_status,
      nominationDueAt: row.nomination_due_at,
      driver: row.driver_callsign || null,
      vehicleRegistration: row.vehicle_registration || null,
      cancelled: row.is_cancelled
    }));
  }

  /** The named chauffeur and vehicle must belong to the company's approved fleet and be in date for the job. */
  private async assertNamedResources(client: any, providerId: string, job: any, dto: { chauffeurId: string; vehicleId: string }) {
      // Chauffeur compliance
      const chRes = await client.query(
        `SELECT c.* FROM chauffeurs c
         JOIN provider_resource_links prl ON prl.chauffeur_id = c.id
         WHERE c.id = $1 AND prl.provider_id = $2;`,
        [dto.chauffeurId, providerId]
      );
      if (chRes.rows.length === 0) {
        throw new BadRequestException('Chauffeur is not an approved member of your company fleet.');
      }
      const chauffeur = chRes.rows[0];

      if (chauffeur.employment_status !== 'active') {
        throw new BadRequestException(`Chauffeur is currently ${chauffeur.employment_status}. Allocation rejected.`);
      }

      // Check chauffeur licence expiry against job pickup date
      const jobDate = new Date(job.pickup_at);
      if (new Date(chauffeur.phv_driver_licence_expiry) <= jobDate) {
        throw new BadRequestException('Chauffeur PHV driver licence expires before or on the scheduled service date.');
      }

      // Vehicle compliance
      const vehRes = await client.query(
        `SELECT v.* FROM physical_vehicles v
         JOIN provider_resource_links prl ON prl.vehicle_id = v.id
         WHERE v.id = $1 AND prl.provider_id = $2;`,
        [dto.vehicleId, providerId]
      );
      if (vehRes.rows.length === 0) {
        throw new BadRequestException('Vehicle is not an approved member of your company fleet.');
      }
      const vehicle = vehRes.rows[0];

      if (vehicle.operating_status !== 'active') {
        throw new BadRequestException(`Vehicle operating status is ${vehicle.operating_status}. Allocation rejected.`);
      }

      if (new Date(vehicle.mot_expiry_date) <= jobDate) {
        throw new BadRequestException('Vehicle MOT certificate expires before or on the scheduled service date.');
      }
      if (new Date(vehicle.insurance_expiry_date) <= jobDate) {
        throw new BadRequestException('Vehicle insurance certificate expires before or on the scheduled service date.');
      }
      if (new Date(vehicle.phv_licence_expiry_date) <= jobDate) {
        throw new BadRequestException('Vehicle PHV licence expires before or on the scheduled service date.');
      }

      return { chauffeur, vehicle };
  }

  async allocateCompanyResources(userId: string, jobId: string, dto: AllocateResourcesDto) {
    const { providerId } = await this.requireCompanyCoordinator(userId);

    return this.db.transaction(async (client) => {
      // 1. Verify job is assigned to this provider
      const jobRes = await client.query(
        `SELECT * FROM booking_jobs WHERE id = $1 AND assigned_provider_id = $2 FOR UPDATE;`,
        [jobId, providerId]
      );
      if (jobRes.rows.length === 0) {
        throw new NotFoundException('Committed job not found for your company.');
      }
      const job = jobRes.rows[0];

      await this.assertNamedResources(client, providerId, job, dto);

      // 4. Create or update assignment
      await client.query(
        `INSERT INTO assignments (job_id, vehicle_id, chauffeur_id, status, assigned_by, provider_id)
         VALUES ($1, $2, $3, 'assigned', $4, $5)
         ON CONFLICT (job_id) WHERE status IN ('assigned', 'acknowledged') DO UPDATE
         SET vehicle_id = $2, chauffeur_id = $3, assigned_by = $4, provider_id = $5, updated_at = NOW();`,
        [jobId, dto.vehicleId, dto.chauffeurId, userId, providerId]
      );

      // 5. Update job status to resources_allocated
      await client.query(
        `UPDATE booking_jobs
         SET provider_commitment_status = 'resources_allocated', assigned_chauffeur_id = $2, assigned_vehicle_id = $3, nomination_due_at = NULL
         WHERE id = $1;`,
        [jobId, dto.chauffeurId, dto.vehicleId]
      );

      // 6. Record reservation to avoid double booking
      const startTime = new Date(new Date(job.pickup_at).getTime() - 45 * 60 * 1000).toISOString();
      const endTime = new Date(new Date(job.requested_dropoff_at).getTime() + 45 * 60 * 1000).toISOString();

      await client.query(
        `INSERT INTO resource_reservations (resource_type, resource_id, job_id, start_time, end_time, status)
         VALUES ('chauffeur', $1, $2, $3, $4, 'committed')
         ON CONFLICT DO NOTHING;`,
        [dto.chauffeurId, jobId, startTime, endTime]
      );

      await client.query(
        `INSERT INTO resource_reservations (resource_type, resource_id, job_id, start_time, end_time, status)
         VALUES ('vehicle', $1, $2, $3, $4, 'committed')
         ON CONFLICT DO NOTHING;`,
        [dto.vehicleId, jobId, startTime, endTime]
      );

      return {
        jobId,
        providerId,
        chauffeurId: dto.chauffeurId,
        vehicleId: dto.vehicleId,
        commitmentStatus: 'resources_allocated'
      };
    });
  }

  async substituteCompanyResources(userId: string, jobId: string, dto: SubstituteResourcesDto) {
    const { providerId } = await this.requireCompanyCoordinator(userId);

    return this.db.transaction(async (client) => {
      const assignRes = await client.query(
        `SELECT * FROM assignments WHERE job_id = $1 AND provider_id = $2 AND status = 'assigned';`,
        [jobId, providerId]
      );
      if (assignRes.rows.length === 0) {
        throw new NotFoundException('Active assignment not found for this job.');
      }
      const existing = assignRes.rows[0];
      const jobRow = (await client.query(`SELECT * FROM booking_jobs WHERE id = $1 FOR UPDATE`, [jobId])).rows[0];
      await this.assertNamedResources(client, providerId, jobRow, { chauffeurId: dto.newChauffeurId, vehicleId: dto.newVehicleId });

      // Record substitution in assignment history
      await client.query(
        `INSERT INTO assignment_history (
           job_id, action, previous_vehicle_id, previous_chauffeur_id,
           new_vehicle_id, new_chauffeur_id, reason, actor_id
         )
         VALUES ($1, 'reassigned', $2, $3, $4, $5, $6, $7);`,
        [
          jobId,
          existing.vehicle_id,
          existing.chauffeur_id,
          dto.newVehicleId,
          dto.newChauffeurId,
          dto.reason,
          userId
        ]
      );

      // Update assignment
      const updated = await client.query(
        `UPDATE assignments
         SET vehicle_id = $1, chauffeur_id = $2, substitution_reason = $3, updated_at = NOW()
         WHERE id = $4
         RETURNING *;`,
        [dto.newVehicleId, dto.newChauffeurId, dto.reason, existing.id]
      );

      // The job and the calendar follow the substitution, so the new driver can work the job and the old one is freed.
      await client.query(`UPDATE booking_jobs SET assigned_chauffeur_id = $2, assigned_vehicle_id = $3 WHERE id = $1`, [jobId, dto.newChauffeurId, dto.newVehicleId]);
      await client.query(`UPDATE resource_reservations SET status = 'released', updated_at = NOW() WHERE job_id = $1 AND status <> 'released'`, [jobId]);
      const start = new Date(new Date(jobRow.pickup_at).getTime() - 45 * 60 * 1000).toISOString();
      const end = new Date(new Date(jobRow.requested_dropoff_at).getTime() + 45 * 60 * 1000).toISOString();
      for (const [type, rid] of [['chauffeur', dto.newChauffeurId], ['vehicle', dto.newVehicleId]] as const) {
        await client.query(`INSERT INTO resource_reservations (resource_type, resource_id, job_id, start_time, end_time, status) VALUES ($1, $2, $3, $4, $5, 'committed') ON CONFLICT DO NOTHING`, [type, rid, jobId, start, end]);
      }
      return updated.rows[0];
    });
  }

  // 7. COMPANY FLEET & DRIVER MEMBERSHIPS MANAGEMENT

  async getCompanyChauffeurs(userId: string) {
    const { providerId } = await this.requireCompanyCoordinator(userId);

    const res = await this.db.query(
      `SELECT c.*, prl.status as link_status
       FROM chauffeurs c
       JOIN provider_resource_links prl ON prl.chauffeur_id = c.id
       WHERE prl.provider_id = $1;`,
      [providerId]
    );
    return res.rows;
  }

  /** Finds a record by its id (when the text is a UUID) or by the given human-friendly condition. */
  private async findId(table: string, col: string, text: string, byText: string): Promise<string | null> {
    const t = String(text || '').trim();
    const isUuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(t);
    const r = await this.db.query(`SELECT ${col} AS id FROM ${table} WHERE ${isUuid ? col + ' = $1' : byText} LIMIT 1`, [t]);
    return r.rows[0]?.id ?? null;
  }

  async linkCompanyChauffeur(userId: string, chauffeurId: string) {
    const { providerId } = await this.requireCompanyCoordinator(userId);
    // The company types the chauffeur's email address (a record id is also accepted).
    chauffeurId = (await this.findId('chauffeurs', 'id', chauffeurId, 'lower(email) = lower($1)'))  || '';
    if (!chauffeurId) throw new NotFoundException('Chauffeur not found. Check the email address.');

    // A company can only request a link; staff approve it after checking compliance documents.
    // (The table's unique key does not catch NULL columns, so look for an existing link first.)
    const existing = await this.db.query(`SELECT * FROM provider_resource_links WHERE provider_id = $1 AND chauffeur_id = $2 LIMIT 1;`, [providerId, chauffeurId]);
    if (existing.rows[0]) return existing.rows[0];
    const res = await this.db.query(
      `INSERT INTO provider_resource_links (provider_id, chauffeur_id, status) VALUES ($1, $2, 'pending_compliance') RETURNING *;`,
      [providerId, chauffeurId]
    );
    return res.rows[0];
  }

  async getCompanyVehicles(userId: string) {
    const { providerId } = await this.requireCompanyCoordinator(userId);

    const res = await this.db.query(
      `SELECT v.*, prl.status as link_status
       FROM physical_vehicles v
       JOIN provider_resource_links prl ON prl.vehicle_id = v.id
       WHERE prl.provider_id = $1;`,
      [providerId]
    );
    return res.rows;
  }

  async linkCompanyVehicle(userId: string, vehicleId: string) {
    const { providerId } = await this.requireCompanyCoordinator(userId);
    // The company types the registration plate (a record id is also accepted).
    vehicleId = (await this.findId('physical_vehicles', 'id', vehicleId, "upper(replace(registration_plate, ' ', '')) = upper(replace($1, ' ', ''))")) || '';
    if (!vehicleId) throw new NotFoundException('Vehicle not found. Check the registration plate.');

    // A company can only request a link; staff approve it after checking compliance documents.
    // (The table's unique key does not catch NULL columns, so look for an existing link first.)
    const existing = await this.db.query(`SELECT * FROM provider_resource_links WHERE provider_id = $1 AND vehicle_id = $2 LIMIT 1;`, [providerId, vehicleId]);
    if (existing.rows[0]) return existing.rows[0];
    const res = await this.db.query(
      `INSERT INTO provider_resource_links (provider_id, vehicle_id, status) VALUES ($1, $2, 'pending_compliance') RETURNING *;`,
      [providerId, vehicleId]
    );
    return res.rows[0];
  }

  /** Staff view of company chauffeur/vehicle links waiting for approval (or all links for one status). */
  async listResourceLinks(status = 'pending_compliance') {
    const res = await this.db.query(
      `SELECT l.id, l.status, l.created_at, l.provider_id, p.business_name AS provider_name,
              l.chauffeur_id, c.full_name AS chauffeur_name, l.vehicle_id, v.registration_plate, v.make, v.model
       FROM provider_resource_links l
       JOIN providers p ON p.id = l.provider_id
       LEFT JOIN chauffeurs c ON c.id = l.chauffeur_id
       LEFT JOIN physical_vehicles v ON v.id = l.vehicle_id
       WHERE l.status = $1
       ORDER BY l.created_at DESC LIMIT 200;`,
      [status]
    );
    return res.rows;
  }

  /**
   * Staff decision on a chauffeur or vehicle link: approve, reject (with a reason) or suspend. A VEHICLE can only be approved once
   * its own documents and the partner's documents are approved and in date, so nobody can be in a supplier group on paper alone.
   */
  async reviewResourceLink(linkId: string, decision: 'approve' | 'suspend' | 'reject', reviewerId?: string, reason?: string) {
    const link = (
      await this.db.query(
        `SELECT l.*, p.type AS provider_type, p.status AS provider_status, p.business_name, v.registration_plate
         FROM provider_resource_links l JOIN providers p ON p.id = l.provider_id LEFT JOIN physical_vehicles v ON v.id = l.vehicle_id WHERE l.id = $1`, [linkId]
      )
    ).rows[0];
    if (!link) throw new NotFoundException('Link not found');
    const note = String(reason || '').trim();
    if ((decision === 'reject' || decision === 'suspend') && link.vehicle_id && note.length < 5) {
      throw new BadRequestException('Give the partner a reason (at least 5 characters).');
    }
    if (decision === 'approve' && link.vehicle_id) {
      const vehicleGaps = await documentGaps(this.db, link.provider_id, link.provider_type, link.vehicle_id);
      const partnerGaps = await documentGaps(this.db, link.provider_id, link.provider_type);
      const gaps = [...vehicleGaps, ...partnerGaps.map((g) => `Partner: ${g}`)];
      if (gaps.length) throw new BadRequestException(`Cannot approve yet. ${gaps.join('; ')}.`);
      if (link.provider_status !== 'active') throw new BadRequestException(`The partner account is ${link.provider_status}, so the vehicle cannot be approved.`);
    }
    const status = decision === 'approve' ? 'approved' : decision === 'reject' ? 'rejected' : 'suspended';
    const res = await this.db.query(
      `UPDATE provider_resource_links SET status = $2, review_note = $3, reviewed_by = $4, reviewed_at = NOW() WHERE id = $1 RETURNING *;`,
      [linkId, status, decision === 'approve' ? null : note || null, reviewerId || null]
    );

    if (link.vehicle_id) {
      // The partner is told what staff decided about the vehicle.
      const plate = link.registration_plate || 'your vehicle';
      const copy = {
        approve: { title: `Vehicle approved: ${plate}`, body: 'Staff approved your vehicle. You can now be added to supplier groups.' },
        reject: { title: `Vehicle needs attention: ${plate}`, body: note.slice(0, 180) },
        suspend: { title: `Vehicle suspended: ${plate}`, body: note.slice(0, 180) }
      }[decision];
      const users = await this.db.query(`SELECT DISTINCT user_id FROM provider_memberships WHERE provider_id = $1 AND status = 'active'`, [link.provider_id]);
      for (const u of users.rows) {
        await this.notifications.createNotification({ userId: u.user_id, title: copy.title, body: copy.body, category: 'alert', route: link.provider_type === 'company' ? '/(partner-company)' : '/(external-chauffeur)', data: { vehicleId: link.vehicle_id, decision } });
      }
    }
    // An approved vehicle may make the partner eligible for supplier groups: tell staff, or join them if auto-join is on.
    if (decision === 'approve' && link.vehicle_id) {
      const autoJoin = await this.groups.afterVehicleApproved(link.provider_id, reviewerId);
      return { ...res.rows[0], autoJoin };
    }
    return res.rows[0];
  }

  // 8. PAYABLES, INVOICES & SETTLEMENTS (No Fake Live Money Movement)

  async submitInvoice(userId: string, dto: SubmitInvoiceDto) {
    const { providerId } = await this.getProviderForUser(userId);

    return this.db.transaction(async (client) => {
      const invRes = await client.query(
        `INSERT INTO supplier_invoices (
           invoice_number, provider_id, total_amount_pence, currency, status,
           completion_evidence_url, notes
         )
         VALUES ($1, $2, $3, $4, 'pending_review', $5, $6)
         RETURNING *;`,
        [
          dto.invoiceNumber,
          providerId,
          dto.totalAmountPence,
          dto.currency || 'GBP',
          dto.completionEvidenceUrl || null,
          dto.notes || null
        ]
      );
      const invoice = invRes.rows[0];

      for (const line of dto.lines) {
        await client.query(
          `INSERT INTO invoice_lines (invoice_id, job_id, description, line_type, amount_pence)
           VALUES ($1, $2, $3, $4, $5);`,
          [invoice.id, line.jobId || null, line.description, line.lineType, line.amountPence]
        );

        if (line.jobId) {
          await client.query(
            `UPDATE payable_allocations
             SET invoice_id = $1, updated_at = NOW()
             WHERE job_id = $2 AND provider_id = $3;`,
            [invoice.id, line.jobId, providerId]
          );
        }
      }

      return invoice;
    });
  }

  async getMyInvoices(userId: string) {
    const { providerId } = await this.getProviderForUser(userId);

    const res = await this.db.query(
      `SELECT * FROM supplier_invoices WHERE provider_id = $1 ORDER BY created_at DESC;`,
      [providerId]
    );
    return res.rows;
  }

  async getMyEarnings(userId: string) {
    const { providerId } = await this.getProviderForUser(userId);

    const res = await this.db.query(
      `SELECT
         COALESCE(SUM(CASE WHEN status = 'pending_review' THEN amount_pence ELSE 0 END), 0) as pending_review_pence,
         COALESCE(SUM(CASE WHEN status = 'approved' THEN amount_pence ELSE 0 END), 0) as approved_pence,
         COALESCE(SUM(CASE WHEN status = 'on_hold' THEN amount_pence ELSE 0 END), 0) as on_hold_pence,
         COALESCE(SUM(CASE WHEN status = 'settled' THEN amount_pence ELSE 0 END), 0) as settled_pence,
         COALESCE(SUM(amount_pence), 0) as total_earnings_pence
       FROM payable_allocations
       WHERE provider_id = $1;`,
      [providerId]
    );

    const payablesRes = await this.db.query(
      `SELECT pa.*, j.service_type, j.pickup_at
       FROM payable_allocations pa
       JOIN booking_jobs j ON pa.job_id = j.id
       WHERE pa.provider_id = $1
       ORDER BY pa.created_at DESC;`,
      [providerId]
    );

    return {
      summary: res.rows[0],
      allocations: payablesRes.rows
    };
  }

  async getAllPayables() {
    const res = await this.db.query(
      `SELECT pa.*, p.business_name, p.type as provider_type, j.service_type, j.pickup_at
       FROM payable_allocations pa
       JOIN providers p ON pa.provider_id = p.id
       JOIN booking_jobs j ON pa.job_id = j.id
       ORDER BY pa.created_at DESC;`
    );
    return res.rows;
  }

  async reviewPayable(reviewerId: string, payableId: string, dto: ReviewPayableDto) {
    const status = dto.action === 'approve' ? 'approved' : 'on_hold';

    const res = await this.db.query(
      `UPDATE payable_allocations
       SET status = $1, hold_reason = $2, updated_at = NOW()
       WHERE id = $3
       RETURNING *;`,
      [status, dto.action === 'hold' ? dto.holdReason || 'Held pending compliance verification' : null, payableId]
    );
    if (res.rows.length === 0) {
      throw new NotFoundException('Payable allocation not found');
    }

    return res.rows[0];
  }

  async recordSettlementBatch(adminId: string, dto: RecordSettlementDto) {
    return this.db.transaction(async (client) => {
      // Sum total from payables
      const payablesRes = await client.query(
        `SELECT id, amount_pence, invoice_id FROM payable_allocations
         WHERE id = ANY($1) AND status = 'approved' FOR UPDATE;`,
        [dto.payableIds]
      );

      if (payablesRes.rows.length === 0) {
        throw new BadRequestException('No approved payables found to settle');
      }

      const totalPence = payablesRes.rows.reduce((acc, row) => acc + row.amount_pence, 0);

      // Create settlement batch (explicitly manual settlement recording with zero fake live bank payout)
      const batchRes = await client.query(
        `INSERT INTO settlement_batches (
           batch_reference, total_amount_pence, currency, status,
           manual_settlement_notes, recorded_by, recorded_at
         )
         VALUES ($1, $2, $3, 'recorded_manually', $4, $5, NOW())
         RETURNING *;`,
        [
          dto.batchReference,
          totalPence,
          dto.currency || 'GBP',
          dto.manualSettlementNotes || 'Manual bank transfer executed and verified by finance staff',
          adminId
        ]
      );
      const batch = batchRes.rows[0];

      // Update payables to settled
      await client.query(
        `UPDATE payable_allocations
         SET status = 'settled', updated_at = NOW()
         WHERE id = ANY($1);`,
        [dto.payableIds]
      );

      // Update linked supplier invoices to settled
      const invoiceIds = payablesRes.rows.map((p) => p.invoice_id).filter(Boolean);
      if (invoiceIds.length > 0) {
        await client.query(
          `UPDATE supplier_invoices
           SET status = 'settled', updated_at = NOW()
           WHERE id = ANY($1);`,
          [invoiceIds]
        );
      }

      return batch;
    });
  }

  async updateBankDetails(userId: string, dto: UpdateBankDetailsDto) {
    const { providerId } = await this.getProviderForUser(userId);

    const maskedAccount = dto.accountNumber.length > 4
      ? `****${dto.accountNumber.slice(-4)}`
      : '****';

    const bankDetails = {
      accountName: dto.accountName,
      bankName: dto.bankName,
      sortCode: dto.sortCode,
      accountNumberMasked: maskedAccount,
      lastVerifiedAt: new Date().toISOString()
    };

    const res = await this.db.query(
      `UPDATE providers
       SET bank_details = $1, updated_at = NOW()
       WHERE id = $2
       RETURNING id, business_name, bank_details;`,
      [JSON.stringify(bankDetails), providerId]
    );

    return res.rows[0];
  }
}
