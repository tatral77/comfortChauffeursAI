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
      publishedMinHours: row.published_min_hours,
      publishedSeatLabel: row.published_seat_label,
      publishedBagLabel: row.published_bag_label,
      verifiedPassengerCapacity: row.verified_passenger_capacity,
      verifiedLuggageRules: row.verified_luggage_rules,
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
        `SELECT * FROM vehicles WHERE active = true ORDER BY display_order ASC, published_hourly_rate_pence ASC`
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
        `SELECT * FROM vehicles WHERE slug = $1 AND active = true LIMIT 1`,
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
