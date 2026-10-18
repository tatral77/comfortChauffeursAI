import { Injectable, NotFoundException } from '@nestjs/common';
import { DatabaseService } from '../database/database.service';
import { Vehicle, SEED_VEHICLES } from '@comfort-chauffeurs/contracts';

@Injectable()
export class VehiclesService {
  constructor(private readonly db: DatabaseService) {}

  private mapRow(row: any): Vehicle {
    return {
      id: row.id,
      slug: row.slug,
      displayName: row.display_name,
      category: row.category,
      shortDescription: row.short_description,
      fullDescription: row.full_description,
      features: Array.isArray(row.features) ? row.features : JSON.parse(row.features || '[]'),
      publicImagePath: row.public_image_path,
      publishedHourlyRatePence: row.published_hourly_rate_pence,
      currency: row.currency,
      publishedMinHours: row.published_min_hours,
      publishedSeatLabel: row.published_seat_label,
      publishedBagLabel: row.published_bag_label,
      verifiedPassengerCapacity: row.verified_passenger_capacity,
      verifiedLuggageRules: row.verified_luggage_rules,
      operationalReviewRequired: row.operational_review_required,
      active: row.active,
      priceSchedule: typeof row.price_schedule === 'object' ? row.price_schedule : JSON.parse(row.price_schedule || '{}')
    };
  }

  async findAll(): Promise<Vehicle[]> {
    try {
      const res = await this.db.query(
        `SELECT * FROM vehicles WHERE active = true ORDER BY published_hourly_rate_pence ASC`
      );
      if (res.rows.length > 0) {
        return res.rows.map(this.mapRow);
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
        return this.mapRow(res.rows[0]);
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
