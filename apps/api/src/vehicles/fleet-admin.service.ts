import {
  BadRequestException,
  ConflictException,
  Inject,
  Injectable,
  Logger,
  NotFoundException
} from '@nestjs/common';
import * as crypto from 'crypto';
import { PoolClient } from 'pg';
import { DatabaseService } from '../database/database.service';
import { STORAGE_ADAPTER, StorageAdapter, matchesMagicBytes } from '../storage/storage.adapter';
import { ScannerService } from '../storage/scanner.service';
import { VehiclesService, imageUrl, mapImage } from './vehicles.service';
import { PhysicalVehicleDto, VehicleListingDto } from './dto/fleet.dto';

export const IMAGE_MAX_BYTES = 8 * 1024 * 1024;
export const IMAGE_ALLOWED_MIME = ['image/jpeg', 'image/png', 'image/webp'] as const;
const MAX_IMAGES_PER_VEHICLE = 30;

/** Listing field -> column, and how to store it. */
const LISTING_COLUMNS: Record<string, { col: string; json?: boolean }> = {
  slug: { col: 'slug' },
  displayName: { col: 'display_name' },
  category: { col: 'category' },
  shortDescription: { col: 'short_description' },
  fullDescription: { col: 'full_description' },
  features: { col: 'features', json: true },
  bestFor: { col: 'best_for', json: true },
  featureGroups: { col: 'feature_groups', json: true },
  fuelType: { col: 'fuel_type' },
  transmission: { col: 'transmission' },
  publishedHourlyRatePence: { col: 'published_hourly_rate_pence' },
  currency: { col: 'currency' },
  publishedMinHours: { col: 'published_min_hours' },
  publishedSeatLabel: { col: 'published_seat_label' },
  publishedBagLabel: { col: 'published_bag_label' },
  verifiedPassengerCapacity: { col: 'verified_passenger_capacity' },
  verifiedLuggageRules: { col: 'verified_luggage_rules' },
  maxLargeSuitcases: { col: 'max_large_suitcases' },
  maxCabinBags: { col: 'max_cabin_bags' },
  operationalReviewRequired: { col: 'operational_review_required' },
  active: { col: 'active' },
  displayOrder: { col: 'display_order' },
  seoTitle: { col: 'seo_title' },
  seoDescription: { col: 'seo_description' },
  priceSchedule: { col: 'price_schedule', json: true }
};

const LISTING_REQUIRED_ON_CREATE = [
  'slug', 'displayName', 'category', 'shortDescription', 'fullDescription',
  'publishedHourlyRatePence', 'publishedSeatLabel', 'publishedBagLabel', 'priceSchedule'
] as const;

const PHYSICAL_COLUMNS = [
  'marketing_vehicle_id', 'registration_plate', 'make', 'model', 'year', 'colour', 'seating_capacity',
  'large_luggage_capacity', 'cabin_luggage_capacity', 'operating_status', 'ownership_type', 'amenities',
  'mot_expiry_date', 'insurance_expiry_date', 'phv_licence_expiry_date', 'phv_licence_number', 'notes',
  'vin', 'fuel_type', 'transmission', 'odometer_miles', 'ulez_compliant', 'mot_last_test_date',
  'mot_certificate_number', 'road_tax_expiry_date', 'insurance_provider', 'insurance_policy_number',
  'last_service_date', 'next_service_due_date', 'next_service_due_miles', 'purchase_date',
  'purchase_price_pence', 'finance_provider', 'finance_monthly_pence', 'finance_end_date'
] as const;

const PHYSICAL_REQUIRED_ON_CREATE = [
  'registration_plate', 'make', 'model', 'year', 'colour', 'seating_capacity',
  'mot_expiry_date', 'insurance_expiry_date', 'phv_licence_expiry_date', 'phv_licence_number'
] as const;

const DATE_COLUMNS = [
  'mot_expiry_date', 'insurance_expiry_date', 'phv_licence_expiry_date', 'mot_last_test_date', 'road_tax_expiry_date',
  'last_service_date', 'next_service_due_date', 'purchase_date', 'finance_end_date'
];

/**
 * The database driver turns DATE columns into local-midnight Date objects, which JSON then shifts to the previous
 * UTC day in time zones ahead of UTC. Calendar dates are returned as plain YYYY-MM-DD strings instead.
 */
export function withCalendarDates<T extends Record<string, any>>(row: T): T {
  const out: Record<string, any> = { ...row };
  for (const c of DATE_COLUMNS) {
    const v = out[c];
    if (v instanceof Date) {
      const pad = (n: number) => String(n).padStart(2, '0');
      out[c] = `${v.getFullYear()}-${pad(v.getMonth() + 1)}-${pad(v.getDate())}`;
    }
  }
  return out as T;
}

@Injectable()
export class FleetAdminService {
  private readonly logger = new Logger(FleetAdminService.name);

  constructor(
    private readonly db: DatabaseService,
    private readonly vehicles: VehiclesService,
    private readonly scanner: ScannerService,
    @Inject(STORAGE_ADAPTER) private readonly storage: StorageAdapter
  ) {}

  private async audit(userId: string, roles: string[], entityId: string, action: string, metadata: object = {}) {
    await this.db
      .query(
        `INSERT INTO audit_events (actor_user_id, actor_role, entity_type, entity_id, action, metadata)
         VALUES ($1, $2, 'vehicle', $3, $4, $5)`,
        [userId, roles[0] || 'admin', entityId, action, JSON.stringify(metadata)]
      )
      .catch((e) => this.logger.warn(`audit write failed: ${e.message}`));
  }

  /* ------------------------------------------------------------------ website listings */

  async listListings() {
    const res = await this.db.query(
      `SELECT v.*,
              (SELECT count(*)::int FROM vehicle_images i WHERE i.vehicle_id = v.id) AS image_count,
              (SELECT count(*)::int FROM physical_vehicles p WHERE p.marketing_vehicle_id = v.id) AS fleet_count
       FROM vehicles v ORDER BY v.display_order ASC, v.display_name ASC`
    );
    const images = await this.vehicles.imagesFor(res.rows.map((r: any) => r.id));
    return res.rows.map((r: any) => ({
      ...this.vehicles.mapRow(r, images.get(r.id) || []),
      imageCount: r.image_count,
      fleetCount: r.fleet_count
    }));
  }

  async getListing(id: string) {
    const res = await this.db.query(
      `SELECT v.*, (SELECT count(*)::int FROM physical_vehicles p WHERE p.marketing_vehicle_id = v.id) AS fleet_count
       FROM vehicles v WHERE v.id = $1`,
      [id]
    );
    if (res.rows.length === 0) throw new NotFoundException('Vehicle listing not found.');
    const images = await this.vehicles.imagesFor([id]);
    return { ...this.vehicles.mapRow(res.rows[0], images.get(id) || []), fleetCount: res.rows[0].fleet_count };
  }

  private validatePriceSchedule(ps: any) {
    if (!ps || typeof ps !== 'object') throw new BadRequestException('A price schedule is required.');
  }

  async createListing(userId: string, roles: string[], dto: VehicleListingDto) {
    const missing = LISTING_REQUIRED_ON_CREATE.filter((k) => (dto as any)[k] === undefined || (dto as any)[k] === '');
    if (missing.length) throw new BadRequestException(`Missing required field(s): ${missing.join(', ')}`);
    this.validatePriceSchedule(dto.priceSchedule);

    const cols: string[] = ['public_image_path'];
    const vals: any[] = [''];
    for (const [key, spec] of Object.entries(LISTING_COLUMNS)) {
      const v = (dto as any)[key];
      if (v === undefined) continue;
      cols.push(spec.col);
      vals.push(spec.json ? JSON.stringify(v) : v);
    }
    try {
      const res = await this.db.query(
        `INSERT INTO vehicles (${cols.join(', ')}) VALUES (${cols.map((_, i) => `$${i + 1}`).join(', ')}) RETURNING id`,
        vals
      );
      await this.audit(userId, roles, res.rows[0].id, 'vehicle_listing_created', { slug: dto.slug });
      return this.getListing(res.rows[0].id);
    } catch (err: any) {
      if (err.code === '23505') throw new ConflictException(`The slug "${dto.slug}" is already used by another listing.`);
      throw err;
    }
  }

  async updateListing(userId: string, roles: string[], id: string, dto: VehicleListingDto) {
    await this.getListing(id);
    const sets: string[] = [];
    const vals: any[] = [id];
    for (const [key, spec] of Object.entries(LISTING_COLUMNS)) {
      const v = (dto as any)[key];
      if (v === undefined) continue;
      if (key === 'priceSchedule') this.validatePriceSchedule(v);
      vals.push(spec.json ? JSON.stringify(v) : v);
      sets.push(`${spec.col} = $${vals.length}`);
    }
    if (sets.length) {
      try {
        await this.db.query(`UPDATE vehicles SET ${sets.join(', ')}, updated_at = NOW() WHERE id = $1`, vals);
      } catch (err: any) {
        if (err.code === '23505') throw new ConflictException(`The slug "${dto.slug}" is already used by another listing.`);
        throw err;
      }
      await this.audit(userId, roles, id, 'vehicle_listing_updated', { fields: Object.keys(dto) });
    }
    return this.getListing(id);
  }

  async deleteListing(userId: string, roles: string[], id: string) {
    const listing = await this.getListing(id);
    const keys = (await this.db.query(`SELECT storage_key FROM vehicle_images WHERE vehicle_id = $1 AND storage_key IS NOT NULL`, [id])).rows;
    try {
      await this.db.query(`DELETE FROM vehicles WHERE id = $1`, [id]);
    } catch (err: any) {
      if (err.code === '23503') {
        throw new ConflictException('This listing is used by bookings or fleet vehicles. Set it to inactive instead of deleting it.');
      }
      throw err;
    }
    for (const k of keys) await this.storage.remove(k.storage_key).catch(() => undefined);
    await this.audit(userId, roles, id, 'vehicle_listing_deleted', { slug: listing.slug });
    return { deleted: true };
  }

  /* ------------------------------------------------------------------ gallery */

  /** Keeps vehicles.public_image_path equal to the primary image, so older consumers keep working. */
  private async syncPrimaryPath(db: { query: PoolClient['query'] } | DatabaseService, vehicleId: string) {
    const p = await (db as any).query(
      `SELECT id, static_path FROM vehicle_images WHERE vehicle_id = $1 ORDER BY is_primary DESC, sort_order ASC, created_at ASC LIMIT 1`,
      [vehicleId]
    );
    const path = p.rows.length ? imageUrl(p.rows[0]) : '';
    await (db as any).query(`UPDATE vehicles SET public_image_path = $2, updated_at = NOW() WHERE id = $1`, [vehicleId, path]);
  }

  async addImage(userId: string, roles: string[], vehicleId: string, contentType: string | undefined, body: unknown, altText?: string) {
    await this.getListing(vehicleId);
    if (!Buffer.isBuffer(body) || body.length === 0) {
      throw new BadRequestException('Send the image as the raw request body with its own Content-Type (JPEG, PNG or WebP).');
    }
    const mime = (contentType || '').split(';')[0].trim().toLowerCase();
    if (!(IMAGE_ALLOWED_MIME as readonly string[]).includes(mime)) {
      throw new BadRequestException('Only JPEG, PNG and WebP images are accepted.');
    }
    if (body.length > IMAGE_MAX_BYTES) throw new BadRequestException(`Images must be ${IMAGE_MAX_BYTES / 1024 / 1024} MB or smaller.`);
    if (!matchesMagicBytes(body, mime)) throw new BadRequestException('The file content does not match its image type.');
    const verdict = await this.scanner.scan(body, mime);
    if (verdict.status === 'infected') throw new BadRequestException(verdict.detail || 'The file was rejected by the safety scan.');

    const count = (await this.db.query(`SELECT count(*)::int n FROM vehicle_images WHERE vehicle_id = $1`, [vehicleId])).rows[0].n;
    if (count >= MAX_IMAGES_PER_VEHICLE) throw new BadRequestException(`A vehicle can have at most ${MAX_IMAGES_PER_VEHICLE} images.`);

    const id = crypto.randomUUID();
    const key = `vehicle-images/${vehicleId}/${id}`;
    await this.storage.put(key, body, mime);
    try {
      const row = await this.db.transaction(async (client) => {
        const ins = await client.query(
          `INSERT INTO vehicle_images (id, vehicle_id, storage_key, mime_type, size_bytes, alt_text, is_primary, sort_order, created_by)
           VALUES ($1, $2, $3, $4, $5, $6,
                   NOT EXISTS (SELECT 1 FROM vehicle_images WHERE vehicle_id = $2),
                   COALESCE((SELECT MAX(sort_order) + 1 FROM vehicle_images WHERE vehicle_id = $2), 0), $7)
           RETURNING *`,
          [id, vehicleId, key, mime, body.length, (altText || '').slice(0, 255), userId]
        );
        await this.syncPrimaryPath(client, vehicleId);
        return ins.rows[0];
      });
      await this.audit(userId, roles, vehicleId, 'vehicle_image_added', { imageId: id });
      return mapImage(row);
    } catch (err) {
      await this.storage.remove(key).catch(() => undefined);
      throw err;
    }
  }

  private async requireImage(vehicleId: string, imageId: string) {
    const r = await this.db.query(`SELECT * FROM vehicle_images WHERE id = $1 AND vehicle_id = $2`, [imageId, vehicleId]);
    if (r.rows.length === 0) throw new NotFoundException('Image not found.');
    return r.rows[0];
  }

  async updateImage(vehicleId: string, imageId: string, altText: string) {
    await this.requireImage(vehicleId, imageId);
    const r = await this.db.query(`UPDATE vehicle_images SET alt_text = $3 WHERE id = $1 AND vehicle_id = $2 RETURNING *`, [imageId, vehicleId, altText]);
    return mapImage(r.rows[0]);
  }

  async setPrimary(userId: string, roles: string[], vehicleId: string, imageId: string) {
    await this.requireImage(vehicleId, imageId);
    await this.db.transaction(async (client) => {
      await client.query(`UPDATE vehicle_images SET is_primary = false WHERE vehicle_id = $1 AND is_primary`, [vehicleId]);
      await client.query(`UPDATE vehicle_images SET is_primary = true WHERE id = $1`, [imageId]);
      await this.syncPrimaryPath(client, vehicleId);
    });
    await this.audit(userId, roles, vehicleId, 'vehicle_image_primary_set', { imageId });
    return this.getListing(vehicleId);
  }

  async reorderImages(vehicleId: string, imageIds: string[]) {
    const existing = (await this.db.query(`SELECT id FROM vehicle_images WHERE vehicle_id = $1`, [vehicleId])).rows.map((r: any) => r.id);
    const unique = new Set(imageIds);
    if (unique.size !== imageIds.length || imageIds.length !== existing.length || !existing.every((id: string) => unique.has(id))) {
      throw new BadRequestException('Send every image of this vehicle exactly once.');
    }
    await this.db.transaction(async (client) => {
      for (let i = 0; i < imageIds.length; i++) {
        await client.query(`UPDATE vehicle_images SET sort_order = $2 WHERE id = $1`, [imageIds[i], i]);
      }
      await this.syncPrimaryPath(client, vehicleId);
    });
    return this.getListing(vehicleId);
  }

  async removeImage(userId: string, roles: string[], vehicleId: string, imageId: string) {
    const img = await this.requireImage(vehicleId, imageId);
    await this.db.transaction(async (client) => {
      await client.query(`DELETE FROM vehicle_images WHERE id = $1`, [imageId]);
      if (img.is_primary) {
        // Promote the next image so a listing with pictures always has a primary one.
        await client.query(
          `UPDATE vehicle_images SET is_primary = true
           WHERE id = (SELECT id FROM vehicle_images WHERE vehicle_id = $1 ORDER BY sort_order ASC, created_at ASC LIMIT 1)`,
          [vehicleId]
        );
      }
      await this.syncPrimaryPath(client, vehicleId);
    });
    if (img.storage_key) await this.storage.remove(img.storage_key).catch(() => undefined);
    await this.audit(userId, roles, vehicleId, 'vehicle_image_removed', { imageId });
    return this.getListing(vehicleId);
  }

  /** Public: bytes of an uploaded image (404 for static files, which the website serves itself). */
  async readUploadedImage(imageId: string): Promise<{ data: Buffer; mime: string } | null> {
    const r = await this.db.query(
      `SELECT i.storage_key, i.mime_type FROM vehicle_images i JOIN vehicles v ON v.id = i.vehicle_id
       WHERE i.id = $1 AND i.storage_key IS NOT NULL`,
      [imageId]
    );
    if (r.rows.length === 0) return null;
    const data = await this.storage.get(r.rows[0].storage_key);
    return data ? { data, mime: r.rows[0].mime_type || 'image/jpeg' } : null;
  }

  /* ------------------------------------------------------------------ physical vehicles (admin-only data) */

  private physicalValues(dto: PhysicalVehicleDto): Array<[string, any]> {
    const out: Array<[string, any]> = [];
    for (const col of PHYSICAL_COLUMNS) {
      const v = (dto as any)[col];
      if (v === undefined) continue;
      out.push([col, col === 'amenities' ? JSON.stringify(v) : v]);
    }
    return out;
  }

  async createPhysical(userId: string, roles: string[], dto: PhysicalVehicleDto) {
    const missing = PHYSICAL_REQUIRED_ON_CREATE.filter((k) => (dto as any)[k] === undefined || (dto as any)[k] === '');
    if (missing.length) throw new BadRequestException(`Missing required field(s): ${missing.join(', ')}`);
    const pairs = this.physicalValues(dto);
    try {
      const res = await this.db.query(
        `INSERT INTO physical_vehicles (${pairs.map((p) => p[0]).join(', ')})
         VALUES (${pairs.map((_, i) => `$${i + 1}`).join(', ')}) RETURNING id`,
        pairs.map((p) => p[1])
      );
      await this.audit(userId, roles, res.rows[0].id, 'fleet_vehicle_created', { plate: dto.registration_plate });
      return this.getPhysical(res.rows[0].id);
    } catch (err: any) {
      if (err.code === '23505') throw new ConflictException(`A vehicle with registration ${dto.registration_plate} already exists.`);
      if (err.code === '23503') throw new BadRequestException('The selected website listing does not exist.');
      throw err;
    }
  }

  async updatePhysical(userId: string, roles: string[], id: string, dto: PhysicalVehicleDto) {
    await this.getPhysical(id);
    const pairs = this.physicalValues(dto);
    for (const req of PHYSICAL_REQUIRED_ON_CREATE) {
      if ((dto as any)[req] === null) throw new BadRequestException(`${req} cannot be cleared.`);
    }
    if (pairs.length) {
      try {
        await this.db.query(
          `UPDATE physical_vehicles SET ${pairs.map((p, i) => `${p[0]} = $${i + 2}`).join(', ')}, updated_at = NOW() WHERE id = $1`,
          [id, ...pairs.map((p) => p[1])]
        );
      } catch (err: any) {
        if (err.code === '23505') throw new ConflictException(`A vehicle with registration ${dto.registration_plate} already exists.`);
        if (err.code === '23503') throw new BadRequestException('The selected website listing does not exist.');
        throw err;
      }
      await this.audit(userId, roles, id, 'fleet_vehicle_updated', { fields: pairs.map((p) => p[0]) });
    }
    return this.getPhysical(id);
  }

  async getPhysical(id: string) {
    const res = await this.db.query(
      `SELECT pv.*, v.display_name AS marketing_vehicle_name, v.slug AS marketing_vehicle_slug, v.public_image_path AS marketing_image
       FROM physical_vehicles pv LEFT JOIN vehicles v ON v.id = pv.marketing_vehicle_id WHERE pv.id = $1`,
      [id]
    );
    if (res.rows.length === 0) throw new NotFoundException('Fleet vehicle not found.');
    return withCalendarDates(res.rows[0]);
  }
}
