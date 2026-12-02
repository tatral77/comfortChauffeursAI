import { Injectable, NotFoundException, BadRequestException, ConflictException } from '@nestjs/common';
import { DatabaseService } from '../database/database.service';
import { withCalendarDates } from '../vehicles/fleet-admin.service';
import {
  CreatePhysicalVehicleDto,
  UpdatePhysicalVehicleDto,
  CreateChauffeurDto,
  CreateResourceBlockDto,
  ReviewLeaveRequestDto
} from './dto/resources.dto';

@Injectable()
export class ResourcesService {
  constructor(private readonly db: DatabaseService) {}

  async listVehicles() {
    const res = await this.db.query(
      `SELECT pv.*, v.display_name as marketing_vehicle_name, v.category as marketing_category
       FROM physical_vehicles pv
       LEFT JOIN vehicles v ON v.id = pv.marketing_vehicle_id
       ORDER BY pv.created_at DESC;`
    );
    return res.rows.map(withCalendarDates);
  }

  async getVehicleById(id: string) {
    const res = await this.db.query(
      `SELECT pv.*, v.display_name as marketing_vehicle_name
       FROM physical_vehicles pv
       LEFT JOIN vehicles v ON v.id = pv.marketing_vehicle_id
       WHERE pv.id = $1;`,
      [id]
    );
    if (res.rows.length === 0) {
      throw new NotFoundException(`Vehicle with ID ${id} not found.`);
    }
    return res.rows[0];
  }

  async createVehicle(dto: CreatePhysicalVehicleDto) {
    const existing = await this.db.query(
      `SELECT id FROM physical_vehicles WHERE registration_plate = $1;`,
      [dto.registration_plate]
    );
    if (existing.rows.length > 0) {
      throw new ConflictException(`Vehicle with registration plate ${dto.registration_plate} already exists.`);
    }

    const res = await this.db.query(
      `INSERT INTO physical_vehicles (
        marketing_vehicle_id, registration_plate, make, model, year, colour,
        seating_capacity, large_luggage_capacity, cabin_luggage_capacity,
        operating_status, ownership_type, amenities, mot_expiry_date,
        insurance_expiry_date, phv_licence_expiry_date, phv_licence_number, notes
      ) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13, $14, $15, $16, $17)
      RETURNING *;`,
      [
        dto.marketing_vehicle_id || null,
        dto.registration_plate,
        dto.make,
        dto.model,
        dto.year,
        dto.colour,
        dto.seating_capacity,
        dto.large_luggage_capacity || 2,
        dto.cabin_luggage_capacity || 2,
        dto.operating_status || 'active',
        dto.ownership_type || 'owned',
        JSON.stringify(dto.amenities || ['Complimentary Wi-Fi', 'Bottled Water']),
        dto.mot_expiry_date,
        dto.insurance_expiry_date,
        dto.phv_licence_expiry_date,
        dto.phv_licence_number,
        dto.notes || null
      ]
    );
    return res.rows[0];
  }

  async updateVehicle(id: string, dto: UpdatePhysicalVehicleDto) {
    await this.getVehicleById(id);
    const updates: string[] = [];
    const values: any[] = [id];
    let idx = 2;

    if (dto.operating_status !== undefined) {
      updates.push(`operating_status = $${idx++}`);
      values.push(dto.operating_status);
    }
    if (dto.mot_expiry_date !== undefined) {
      updates.push(`mot_expiry_date = $${idx++}`);
      values.push(dto.mot_expiry_date);
    }
    if (dto.insurance_expiry_date !== undefined) {
      updates.push(`insurance_expiry_date = $${idx++}`);
      values.push(dto.insurance_expiry_date);
    }
    if (dto.phv_licence_expiry_date !== undefined) {
      updates.push(`phv_licence_expiry_date = $${idx++}`);
      values.push(dto.phv_licence_expiry_date);
    }
    if (dto.notes !== undefined) {
      updates.push(`notes = $${idx++}`);
      values.push(dto.notes);
    }

    if (updates.length === 0) {
      return this.getVehicleById(id);
    }

    updates.push(`updated_at = NOW()`);
    const res = await this.db.query(
      `UPDATE physical_vehicles SET ${updates.join(', ')} WHERE id = $1 RETURNING *;`,
      values
    );
    return res.rows[0];
  }

  async listChauffeurs() {
    const res = await this.db.query(
      `SELECT c.*, p.full_name as profile_name, p.status as profile_status
       FROM chauffeurs c
       JOIN profiles p ON p.id = c.user_id
       ORDER BY c.created_at DESC;`
    );
    return res.rows;
  }

  async getChauffeurById(id: string) {
    const res = await this.db.query(
      `SELECT c.*, p.full_name as profile_name, p.status as profile_status
       FROM chauffeurs c
       JOIN profiles p ON p.id = c.user_id
       WHERE c.id = $1;`,
      [id]
    );
    if (res.rows.length === 0) {
      throw new NotFoundException(`Chauffeur with ID ${id} not found.`);
    }
    const r = await this.db.query(
      `SELECT COUNT(*)::int AS reviews, ROUND(AVG(rating)::numeric, 2) AS average FROM customer_reviews WHERE chauffeur_id = $1 AND status IN ('published', 'reported')`,
      [id]
    );
    return { ...res.rows[0], rating: { average: r.rows[0].reviews ? Number(r.rows[0].average) : null, reviews: r.rows[0].reviews } };
  }

  async createChauffeur(dto: CreateChauffeurDto) {
    const existingCallsign = await this.db.query(
      `SELECT id FROM chauffeurs WHERE callsign = $1;`,
      [dto.callsign]
    );
    if (existingCallsign.rows.length > 0) {
      throw new ConflictException(`Chauffeur with callsign ${dto.callsign} already exists.`);
    }

    const profileRes = await this.db.query(`SELECT id FROM profiles WHERE email = $1;`, [dto.email]);
    let profileId: string;
    if (profileRes.rows.length === 0) {
      // Create profile with default password
      const crypto = require('crypto');
      const salt = crypto.randomBytes(16).toString('hex');
      const hash = crypto.pbkdf2Sync('ComfortChauffeur2026!', salt, 1000, 64, 'sha512').toString('hex');
      const ins = await this.db.query(
        `INSERT INTO profiles (email, full_name, phone, password_hash, status)
         VALUES ($1, $2, $3, $4, 'active') RETURNING id;`,
        [dto.email, dto.full_name, dto.phone, `${salt}:${hash}`]
      );
      profileId = ins.rows[0].id;
    } else {
      profileId = profileRes.rows[0].id;
    }

    await this.db.query(
      `INSERT INTO role_memberships (user_id, role)
       VALUES ($1, 'company_chauffeur')
       ON CONFLICT (user_id, role) DO NOTHING;`,
      [profileId]
    );

    const res = await this.db.query(
      `INSERT INTO chauffeurs (
        user_id, callsign, full_name, phone, email,
        phv_driver_licence_number, phv_driver_licence_expiry,
        dvla_driving_licence_number, dvla_driving_licence_expiry,
        dbs_check_expiry, medical_check_expiry, capabilities, employment_status
      ) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13)
      RETURNING *;`,
      [
        profileId,
        dto.callsign,
        dto.full_name,
        dto.phone,
        dto.email,
        dto.phv_driver_licence_number,
        dto.phv_driver_licence_expiry,
        dto.dvla_driving_licence_number,
        dto.dvla_driving_licence_expiry,
        dto.dbs_check_expiry,
        dto.medical_check_expiry,
        JSON.stringify(dto.capabilities || ['vip', 'airport_transfers']),
        dto.employment_status || 'active'
      ]
    );

    // Create default shifts
    const chauffeurId = res.rows[0].id;
    for (let day = 0; day <= 6; day++) {
      await this.db.query(
        `INSERT INTO shifts (chauffeur_id, day_of_week, start_time, end_time, is_active)
         VALUES ($1, $2, '07:00:00', '21:00:00', true);`,
        [chauffeurId, day]
      );
    }

    return res.rows[0];
  }

  async listLeaveRequests() {
    const res = await this.db.query(
      `SELECT lr.*, c.callsign, c.full_name, p.full_name as reviewer_name
       FROM leave_requests lr
       JOIN chauffeurs c ON c.id = lr.chauffeur_id
       LEFT JOIN profiles p ON p.id = lr.reviewed_by
       ORDER BY lr.created_at DESC;`
    );
    return res.rows;
  }

  async reviewLeaveRequest(id: string, reviewerId: string, dto: ReviewLeaveRequestDto) {
    const lr = await this.db.query(`SELECT * FROM leave_requests WHERE id = $1;`, [id]);
    if (lr.rows.length === 0) {
      throw new NotFoundException(`Leave request ${id} not found.`);
    }
    const leave = lr.rows[0];

    const res = await this.db.query(
      `UPDATE leave_requests
       SET status = $1, reviewed_by = $2, reviewed_at = NOW(), notes = $3
       WHERE id = $4
       RETURNING *;`,
      [dto.status, reviewerId, dto.notes || null, id]
    );

    if (dto.status === 'approved') {
      const startDateStr = leave.start_date instanceof Date
        ? leave.start_date.toISOString().split('T')[0]
        : String(leave.start_date).split('T')[0];
      const endDateStr = leave.end_date instanceof Date
        ? leave.end_date.toISOString().split('T')[0]
        : String(leave.end_date).split('T')[0];

      // Add resource block for chauffeur
      await this.db.query(
        `INSERT INTO resource_blocks (
          resource_type, resource_id, start_time, end_time, block_type, reason, created_by
        ) VALUES ('chauffeur', $1, $2::timestamptz, $3::timestamptz, 'leave', $4, $5);`,
        [
          leave.chauffeur_id,
          `${startDateStr}T00:00:00Z`,
          `${endDateStr}T23:59:59Z`,
          leave.reason,
          reviewerId
        ]
      );
    }

    return res.rows[0];
  }

  async listResourceBlocks(resourceType?: string, resourceId?: string) {
    let q = `SELECT * FROM resource_blocks WHERE 1=1`;
    const params: any[] = [];
    if (resourceType) {
      params.push(resourceType);
      q += ` AND resource_type = $${params.length}`;
    }
    if (resourceId) {
      params.push(resourceId);
      q += ` AND resource_id = $${params.length}`;
    }
    q += ` ORDER BY start_time ASC;`;
    const res = await this.db.query(q, params);
    return res.rows;
  }

  async createResourceBlock(creatorId: string, dto: CreateResourceBlockDto) {
    const res = await this.db.query(
      `INSERT INTO resource_blocks (
        resource_type, resource_id, start_time, end_time, block_type, reason, created_by
      ) VALUES ($1, $2, $3, $4, $5, $6, $7)
      RETURNING *;`,
      [
        dto.resource_type,
        dto.resource_id,
        dto.start_time,
        dto.end_time,
        dto.block_type,
        dto.reason,
        creatorId
      ]
    );
    return res.rows[0];
  }

  async listDefectReports() {
    const res = await this.db.query(
      `SELECT dr.*, pv.registration_plate, pv.make, pv.model, c.callsign, c.full_name as chauffeur_name
       FROM defect_reports dr
       JOIN physical_vehicles pv ON pv.id = dr.vehicle_id
       JOIN chauffeurs c ON c.id = dr.chauffeur_id
       ORDER BY dr.created_at DESC;`
    );
    return res.rows;
  }

  async resolveDefectReport(id: string, resolverId: string, actionTaken: string) {
    const dr = await this.db.query(`SELECT * FROM defect_reports WHERE id = $1;`, [id]);
    if (dr.rows.length === 0) {
      throw new NotFoundException(`Defect report ${id} not found.`);
    }

    const res = await this.db.query(
      `UPDATE defect_reports
       SET status = 'resolved', action_taken = $1, resolved_by = $2, resolved_at = NOW()
       WHERE id = $3
       RETURNING *;`,
      [actionTaken, resolverId, id]
    );

    // If critical, return vehicle to active if no other unresolved critical defects
    const vehicleId = dr.rows[0].vehicle_id;
    const remainingCritical = await this.db.query(
      `SELECT id FROM defect_reports WHERE vehicle_id = $1 AND severity = 'critical' AND status != 'resolved';`,
      [vehicleId]
    );
    if (remainingCritical.rows.length === 0) {
      await this.db.query(
        `UPDATE physical_vehicles SET operating_status = 'active', updated_at = NOW() WHERE id = $1 AND operating_status = 'maintenance';`,
        [vehicleId]
      );
      // The vehicle is serviceable again, so its open defect escalations no longer need attention.
      await this.db.query(
        `UPDATE operational_tasks SET status = 'resolved', resolved_at = NOW()
         WHERE task_type = 'defect_reported' AND reference_id = $1 AND status <> 'resolved';`,
        [vehicleId]
      );
    }

    return res.rows[0];
  }
}
