import { BadRequestException, ConflictException, ForbiddenException, Injectable, NotFoundException } from '@nestjs/common';
import { DatabaseService } from '../database/database.service';
import { NotificationsService } from '../notifications/notifications.service';
import { PARTNER_DOCS, VEHICLE_DOCS, documentGaps, isoDate } from './partner-requirements';

export interface VehicleInput {
  category?: string;
  make?: string;
  model?: string;
  year?: number | string;
  colour?: string;
  registrationPlate?: string;
  seatingCapacity?: number | string;
  largeLuggageCapacity?: number | string;
  cabinLuggageCapacity?: number | string;
  motExpiryDate?: string;
  insuranceExpiryDate?: string;
  phvLicenceNumber?: string;
  phvLicenceExpiryDate?: string;
  notes?: string;
}

const today = () => isoDate(new Date());
const text = (v: unknown, max: number) => String(v ?? '').trim().slice(0, max);
const int = (v: unknown, min: number, max: number, field: string) => {
  const n = Number(v);
  if (!Number.isInteger(n) || n < min || n > max) throw new BadRequestException(`${field} must be a whole number from ${min} to ${max}.`);
  return n;
};
const futureDate = (v: unknown, field: string) => {
  const s = text(v, 10);
  if (!/^\d{4}-\d{2}-\d{2}$/.test(s) || Number.isNaN(new Date(s).getTime())) throw new BadRequestException(`${field} must be a date (YYYY-MM-DD).`);
  if (s < today()) throw new BadRequestException(`${field} is in the past. Renew it first, then add the vehicle.`);
  return s;
};

/**
 * A partner's own vehicles. A vehicle is only usable for work once staff approve it, and ANY change to it sends it back for
 * approval again. All reads and writes are limited to the signed-in partner's own provider.
 */
@Injectable()
export class PartnerVehiclesService {
  constructor(
    private readonly db: DatabaseService,
    private readonly notifications: NotificationsService
  ) {}

  private async provider(userId: string) {
    const r = (
      await this.db.query(
        `SELECT p.id, p.type, p.status, p.business_name FROM provider_memberships m JOIN providers p ON p.id = m.provider_id
         WHERE m.user_id = $1 AND m.status = 'active' ORDER BY m.created_at LIMIT 1`, [userId]
      )
    ).rows[0];
    if (!r) throw new ForbiddenException('Your partner account is not set up yet.');
    return r as { id: string; type: string; status: string; business_name: string };
  }

  /** The partner's onboarding steps, for the dashboard checklist. */
  async checklist(userId: string) {
    const p = await this.provider(userId);
    const [partnerGaps, vehicles, coverage, bank, groups] = await Promise.all([
      documentGaps(this.db, p.id, p.type),
      this.db.query(
        `SELECT l.status FROM provider_resource_links l JOIN physical_vehicles v ON v.id = l.vehicle_id WHERE l.provider_id = $1 AND v.operating_status <> 'decommissioned'`, [p.id]
      ),
      this.db.query(`SELECT COUNT(*)::int AS n FROM provider_coverage WHERE provider_id = $1 AND is_active = true`, [p.id]),
      this.db.query(`SELECT bank_details IS NOT NULL AS has FROM providers WHERE id = $1`, [p.id]),
      this.db.query(`SELECT COUNT(*)::int AS n FROM dispatch_group_members WHERE provider_id = $1 AND status = 'approved'`, [p.id])
    ]);
    const hasVehicle = vehicles.rows.length > 0;
    const approved = vehicles.rows.some((v: any) => v.status === 'approved');
    const base = p.type === 'company' ? '/partner-company' : '/external-chauffeur';
    const steps = [
      { key: 'approved', label: 'Application approved', done: true, href: null as string | null, hint: '' },
      { key: 'documents', label: p.type === 'company' ? 'Company documents approved' : 'Your licences approved', done: partnerGaps.length === 0, href: `${base}/documents`, hint: partnerGaps.join('; ') },
      { key: 'vehicle', label: 'Add a vehicle', done: hasVehicle, href: `${base}/vehicles`, hint: 'Type, make, model, MOT, insurance and PHV licence.' },
      { key: 'vehicle_approved', label: 'Vehicle approved by our team', done: approved, href: `${base}/vehicles`, hint: hasVehicle ? 'Upload its four documents; we check them and approve.' : 'Add a vehicle first.' },
      { key: 'coverage', label: 'Areas you cover (needed for some groups)', done: coverage.rows[0].n > 0, href: `${base}/vehicles`, hint: 'Optional, but groups for an area need it.', optional: true },
      { key: 'bank', label: 'Bank details for payments', done: !!bank.rows[0]?.has, href: `${base}/earnings`, hint: 'So we can pay you.' },
      { key: 'group', label: 'In at least one supplier group', done: groups.rows[0].n > 0, href: `${base}/vehicles`, hint: approved ? 'Our team adds you to groups that fit your vehicle.' : 'Possible once a vehicle is approved.' }
    ];
    const required = steps.filter((s: any) => !s.optional);
    return { steps, progress: Math.round((required.filter((s) => s.done).length / required.length) * 100) };
  }

  async providerIdFor(userId: string): Promise<string> {
    return (await this.provider(userId)).id;
  }

  private async categories(): Promise<Array<{ category: string; vehicleId: string }>> {
    const r = await this.db.query(`SELECT category, MIN(id::text) AS vehicle_id FROM vehicles WHERE active = true AND category IS NOT NULL GROUP BY category ORDER BY category`);
    return r.rows.map((x: any) => ({ category: x.category, vehicleId: x.vehicle_id }));
  }

  async meta(userId: string) {
    const p = await this.provider(userId);
    return {
      provider: { id: p.id, type: p.type, status: p.status, name: p.business_name },
      categories: (await this.categories()).map((c) => c.category),
      vehicleDocuments: VEHICLE_DOCS,
      partnerDocuments: PARTNER_DOCS[p.type] || [],
      partnerGaps: await documentGaps(this.db, p.id, p.type)
    };
  }

  async list(userId: string) {
    const p = await this.provider(userId);
    const rows = (
      await this.db.query(
        `SELECT l.id AS link_id, l.status AS link_status, l.review_note, l.reviewed_at, l.submitted_at,
                v.id, v.registration_plate, v.make, v.model, v.year, v.colour, v.seating_capacity, v.large_luggage_capacity, v.cabin_luggage_capacity,
                v.mot_expiry_date, v.insurance_expiry_date, v.phv_licence_number, v.phv_licence_expiry_date, v.operating_status, v.notes, mv.category
         FROM provider_resource_links l JOIN physical_vehicles v ON v.id = l.vehicle_id LEFT JOIN vehicles mv ON mv.id = v.marketing_vehicle_id
         WHERE l.provider_id = $1 AND v.operating_status <> 'decommissioned' ORDER BY l.created_at`, [p.id]
      )
    ).rows;
    const out = [];
    for (const v of rows) {
      const gaps = await documentGaps(this.db, p.id, p.type, v.id);
      const docs = (
        await this.db.query(`SELECT id, document_type, document_name, status, expiry_date FROM compliance_documents WHERE vehicle_id = $1 ORDER BY created_at DESC`, [v.id])
      ).rows;
      out.push({ ...v, gaps, documents: docs, readyForReview: gaps.length === 0 });
    }
    return { vehicles: out, partnerGaps: await documentGaps(this.db, p.id, p.type), providerStatus: p.status };
  }

  private async validate(input: VehicleInput, existingPlateOwner?: string) {
    const cats = await this.categories();
    const cat = cats.find((c) => c.category.toLowerCase() === text(input.category, 100).toLowerCase());
    if (!cat) throw new BadRequestException(`Choose a vehicle type from: ${cats.map((c) => c.category).join(', ')}.`);
    const make = text(input.make, 100);
    const model = text(input.model, 100);
    const colour = text(input.colour, 50);
    if (!make) throw new BadRequestException('Make is required.');
    if (!model) throw new BadRequestException('Model is required.');
    if (!colour) throw new BadRequestException('Colour is required.');
    const plate = text(input.registrationPlate, 20).toUpperCase().replace(/\s+/g, '');
    if (!/^[A-Z0-9]{2,12}$/.test(plate)) throw new BadRequestException('Enter the registration plate letters and numbers only (2 to 12 characters).');
    const year = int(input.year, 1990, new Date().getFullYear() + 1, 'Year');
    const phvNo = text(input.phvLicenceNumber, 100);
    if (!phvNo) throw new BadRequestException('PHV vehicle licence number is required.');
    const dup = (await this.db.query(`SELECT id FROM physical_vehicles WHERE REPLACE(UPPER(registration_plate), ' ', '') = $1`, [plate])).rows[0];
    if (dup && dup.id !== existingPlateOwner) throw new ConflictException('A vehicle with this registration is already on the platform. If it is yours, contact us.');
    return {
      marketingVehicleId: cat.vehicleId,
      category: cat.category,
      make, model, colour, plate, year,
      seats: int(input.seatingCapacity, 1, 16, 'Seats'),
      large: int(input.largeLuggageCapacity ?? 2, 0, 10, 'Large luggage'),
      cabin: int(input.cabinLuggageCapacity ?? 2, 0, 10, 'Cabin luggage'),
      mot: futureDate(input.motExpiryDate, 'MOT expiry date'),
      insurance: futureDate(input.insuranceExpiryDate, 'Insurance expiry date'),
      phvExpiry: futureDate(input.phvLicenceExpiryDate, 'PHV vehicle licence expiry date'),
      phvNo,
      notes: text(input.notes, 500) || null
    };
  }

  async create(userId: string, input: VehicleInput) {
    const p = await this.provider(userId);
    if (p.status !== 'active') throw new ForbiddenException(`Your account is ${p.status}, so vehicles cannot be added.`);
    const v = await this.validate(input);
    const id = await this.db.transaction(async (client) => {
      const row = await client.query(
        `INSERT INTO physical_vehicles (marketing_vehicle_id, registration_plate, make, model, year, colour, seating_capacity, large_luggage_capacity, cabin_luggage_capacity,
           mot_expiry_date, insurance_expiry_date, phv_licence_expiry_date, phv_licence_number, operating_status, ownership_type, provider_id, submitted_by, notes)
         VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,'active','owned',$14,$15,$16) RETURNING id`,
        [v.marketingVehicleId, v.plate, v.make, v.model, v.year, v.colour, v.seats, v.large, v.cabin, v.mot, v.insurance, v.phvExpiry, v.phvNo, p.id, userId, v.notes]
      );
      await client.query(`INSERT INTO provider_resource_links (provider_id, vehicle_id, status, submitted_at) VALUES ($1, $2, 'pending_compliance', NOW())`, [p.id, row.rows[0].id]);
      return row.rows[0].id as string;
    });
    this.tellStaff('Partner vehicle to review', `${p.business_name} added ${v.plate} (${v.make} ${v.model}). Check its details and documents.`);
    return { id, status: 'pending_compliance', gaps: await documentGaps(this.db, p.id, p.type, id) };
  }

  async update(userId: string, vehicleId: string, input: VehicleInput) {
    const p = await this.provider(userId);
    const cur = (
      await this.db.query(
        `SELECT v.*, l.id AS link_id, l.status AS link_status, mv.category FROM physical_vehicles v
         JOIN provider_resource_links l ON l.vehicle_id = v.id AND l.provider_id = $2 LEFT JOIN vehicles mv ON mv.id = v.marketing_vehicle_id
         WHERE v.id = $1`, [vehicleId, p.id]
      )
    ).rows[0];
    if (!cur) throw new NotFoundException('Vehicle not found.');
    if (p.status !== 'active') throw new ForbiddenException(`Your account is ${p.status}, so vehicles cannot be changed.`);
    const v = await this.validate({ ...this.asInput(cur), ...input }, vehicleId);
    const same =
      cur.registration_plate === v.plate && cur.make === v.make && cur.model === v.model && Number(cur.year) === v.year && cur.colour === v.colour &&
      Number(cur.seating_capacity) === v.seats && Number(cur.large_luggage_capacity) === v.large && Number(cur.cabin_luggage_capacity) === v.cabin &&
      isoDate(cur.mot_expiry_date) === v.mot && isoDate(cur.insurance_expiry_date) === v.insurance &&
      isoDate(cur.phv_licence_expiry_date) === v.phvExpiry && cur.phv_licence_number === v.phvNo && String(cur.category || '').toLowerCase() === v.category.toLowerCase() &&
      (cur.notes || null) === v.notes;
    if (same) return { changed: false, status: cur.link_status };

    await this.db.transaction(async (client) => {
      await client.query(
        `UPDATE physical_vehicles SET marketing_vehicle_id = $2, registration_plate = $3, make = $4, model = $5, year = $6, colour = $7, seating_capacity = $8,
           large_luggage_capacity = $9, cabin_luggage_capacity = $10, mot_expiry_date = $11, insurance_expiry_date = $12, phv_licence_expiry_date = $13,
           phv_licence_number = $14, notes = $15, updated_at = NOW() WHERE id = $1`,
        [vehicleId, v.marketingVehicleId, v.plate, v.make, v.model, v.year, v.colour, v.seats, v.large, v.cabin, v.mot, v.insurance, v.phvExpiry, v.phvNo, v.notes]
      );
      // Staff approve every change: back to "to review" (a vehicle staff suspended stays suspended until they decide).
      if (cur.link_status !== 'suspended') {
        await client.query(`UPDATE provider_resource_links SET status = 'pending_compliance', review_note = NULL, reviewed_by = NULL, reviewed_at = NULL, submitted_at = NOW() WHERE id = $1`, [cur.link_id]);
      }
    });
    if (cur.link_status !== 'suspended') {
      this.tellStaff('Partner vehicle changed', `${p.business_name} changed ${v.plate}. It needs approval again before it counts toward groups.`);
    }
    return { changed: true, status: cur.link_status === 'suspended' ? 'suspended' : 'pending_compliance', gaps: await documentGaps(this.db, p.id, p.type, vehicleId) };
  }

  async retire(userId: string, vehicleId: string) {
    const p = await this.provider(userId);
    const cur = (await this.db.query(`SELECT l.id AS link_id FROM provider_resource_links l WHERE l.provider_id = $1 AND l.vehicle_id = $2`, [p.id, vehicleId])).rows[0];
    if (!cur) throw new NotFoundException('Vehicle not found.');
    const open = (
      await this.db.query(
        `SELECT COUNT(*)::int AS n FROM booking_jobs WHERE assigned_vehicle_id = $1 AND NOT is_cancelled AND service_status NOT IN ('completed', 'no_show')`, [vehicleId]
      )
    ).rows[0].n;
    if (open > 0) throw new ConflictException('This vehicle is on a job that is not finished yet. Ask us to move the job first.');
    await this.db.transaction(async (client) => {
      await client.query(`UPDATE physical_vehicles SET operating_status = 'decommissioned', updated_at = NOW() WHERE id = $1`, [vehicleId]);
      await client.query(`UPDATE provider_resource_links SET status = 'suspended', review_note = 'Removed by the partner' WHERE id = $1`, [cur.link_id]);
    });
    return { success: true };
  }

  private asInput(cur: any): VehicleInput {
    return {
      category: cur.category, make: cur.make, model: cur.model, year: cur.year, colour: cur.colour, registrationPlate: cur.registration_plate,
      seatingCapacity: cur.seating_capacity, largeLuggageCapacity: cur.large_luggage_capacity, cabinLuggageCapacity: cur.cabin_luggage_capacity,
      motExpiryDate: isoDate(cur.mot_expiry_date), insuranceExpiryDate: isoDate(cur.insurance_expiry_date),
      phvLicenceNumber: cur.phv_licence_number, phvLicenceExpiryDate: isoDate(cur.phv_licence_expiry_date), notes: cur.notes
    };
  }

  private tellStaff(title: string, body: string) {
    this.notifications.notifyRoles({ title, body, category: 'alert', route: '/(admin)/partners' }).catch(() => undefined);
  }
}
