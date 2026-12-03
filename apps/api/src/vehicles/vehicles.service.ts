import { Injectable, NotFoundException } from '@nestjs/common';
import { DatabaseService } from '../database/database.service';
import { Vehicle, VehicleImage, SEED_VEHICLES } from '@comfort-chauffeurs/contracts';

/** Site-relative URL of a gallery image: a static file as-is, an uploaded one through /vehicle-media. */
export const imageUrl = (img: { id: string; static_path?: string | null }): string =>
  img.static_path || `/vehicle-media/${img.id}`;

export const mapImage = (row: any): VehicleImage => ({
  id: row.id,
  url: imageUrl(row),
  altText: row.alt_text || '',
  isPrimary: !!row.is_primary,
  sortOrder: row.sort_order
});

const parseJson = <T>(v: any, fallback: T): T => {
  if (v === null || v === undefined) return fallback;
  if (typeof v === 'string') {
    try { return JSON.parse(v); } catch { return fallback; }
  }
  return v;
};

@Injectable()
export class VehiclesService {
  constructor(private readonly db: DatabaseService) {}

  mapRow(row: any, images: VehicleImage[] = []): Vehicle {
    const primary = images.find((i) => i.isPrimary) || images[0];
    return {
      id: row.id,
      slug: row.slug,
      displayName: row.display_name,
      category: row.category,
      shortDescription: row.short_description,
      fullDescription: row.full_description,
      features: parseJson<string[]>(row.features, []),
      bestFor: parseJson<string[]>(row.best_for, []),
      featureGroups: parseJson<Array<{ title: string; items: string[] }>>(row.feature_groups, []),
      fuelType: row.fuel_type ?? null,
      transmission: row.transmission ?? null,
      publicImagePath: primary ? primary.url : row.public_image_path,
      images,
      publishedHourlyRatePence: row.published_hourly_rate_pence,
      currency: row.currency,
      // The minimum set in Admin > Pricing for the vehicle is the one customers see and are held to; the listing figure is only a fallback.
      publishedMinHours: row.rate_min_hours != null ? Number(row.rate_min_hours) : row.published_min_hours,
      publishedSeatLabel: row.published_seat_label,
      publishedBagLabel: row.published_bag_label,
      verifiedPassengerCapacity: row.verified_passenger_capacity,
      verifiedLuggageRules: row.verified_luggage_rules,
      maxLargeSuitcases: row.max_large_suitcases ?? null,
      maxCabinBags: row.max_cabin_bags ?? null,
      operationalReviewRequired: row.operational_review_required,
      active: row.active,
      displayOrder: row.display_order,
      seoTitle: row.seo_title ?? null,
      seoDescription: row.seo_description ?? null,
      priceSchedule: parseJson(row.price_schedule, {} as any)
    };
  }

  /** Gallery per vehicle, primary first. */
  async imagesFor(vehicleIds: string[]): Promise<Map<string, VehicleImage[]>> {
    const out = new Map<string, VehicleImage[]>();
    if (vehicleIds.length === 0) return out;
    const res = await this.db.query(
      `SELECT * FROM vehicle_images WHERE vehicle_id = ANY($1::uuid[])
       ORDER BY is_primary DESC, sort_order ASC, created_at ASC`,
      [vehicleIds]
    );
    for (const r of res.rows) {
      const list = out.get(r.vehicle_id) || [];
      list.push(mapImage(r));
      out.set(r.vehicle_id, list);
    }
    return out;
  }

  async findAll(): Promise<Vehicle[]> {
    try {
      const res = await this.db.query(
        `SELECT v.*, r.minimum_hours AS rate_min_hours FROM vehicles v LEFT JOIN LATERAL (SELECT x.minimum_hours FROM vehicle_rates x WHERE x.vehicle_id = v.id AND x.effective_from <= (NOW() AT TIME ZONE 'Europe/London')::date ORDER BY x.effective_from DESC, x.created_at DESC LIMIT 1) r ON TRUE WHERE v.active = true ORDER BY v.display_order ASC, v.published_hourly_rate_pence ASC`
      );
      if (res.rows.length > 0) {
        const images = await this.imagesFor(res.rows.map((r: any) => r.id));
        return res.rows.map((r: any) => this.mapRow(r, images.get(r.id) || []));
      }
    } catch (err) {
      // Fallback to local verified seeds if DB unavailable
    }
    return SEED_VEHICLES.filter((v) => v.active);
  }

  async findBySlug(slug: string): Promise<Vehicle> {
    try {
      const res = await this.db.query(
        `SELECT v.*, r.minimum_hours AS rate_min_hours FROM vehicles v LEFT JOIN LATERAL (SELECT x.minimum_hours FROM vehicle_rates x WHERE x.vehicle_id = v.id AND x.effective_from <= (NOW() AT TIME ZONE 'Europe/London')::date ORDER BY x.effective_from DESC, x.created_at DESC LIMIT 1) r ON TRUE WHERE v.slug = $1 AND v.active = true LIMIT 1`,
        [slug]
      );
      if (res.rows.length > 0) {
        const images = await this.imagesFor([res.rows[0].id]);
        return this.mapRow(res.rows[0], images.get(res.rows[0].id) || []);
      }
    } catch (err) {
      // fallback
    }

    const local = SEED_VEHICLES.find((v) => v.slug === slug && v.active);
    if (!local) {
      throw new NotFoundException(`Vehicle with slug '${slug}' not found or inactive`);
    }
    return local;
  }
}
