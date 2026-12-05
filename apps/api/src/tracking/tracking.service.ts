import { Injectable, NotFoundException, ConflictException, BadRequestException, HttpException, HttpStatus } from '@nestjs/common';
import { DatabaseService } from '../database/database.service';

const STAFF_ROLES = ['admin', 'operations', 'dispatcher', 'customer_support'];
/** Positions are only taken, and only shown, while the car is on its way or the journey is under way. */
const LIVE = ['en_route', 'arrived', 'passenger_onboard', 'in_progress'];
/** A position older than this is not shown as "live". */
const FRESH_SECONDS = 120;
const MIN_GAP_SECONDS = 5;

export interface PingDto { lat: number; lng: number; accuracy_m?: number; heading_deg?: number; speed_mps?: number }

@Injectable()
export class TrackingService {
  constructor(private readonly db: DatabaseService) {}

  /** The assigned chauffeur's phone reports where the car is. Refused outside an active journey and when sent too often. */
  async report(userId: string, jobId: string, dto: PingDto) {
    const lat = Number(dto.lat), lng = Number(dto.lng);
    if (!Number.isFinite(lat) || !Number.isFinite(lng) || Math.abs(lat) > 90 || Math.abs(lng) > 180) throw new BadRequestException('The position is not valid.');
    const job = (await this.db.query(
      `SELECT j.id, j.service_status, j.is_cancelled, c.id AS chauffeur_id
       FROM booking_jobs j JOIN chauffeurs c ON c.id = j.assigned_chauffeur_id WHERE j.id = $1 AND c.user_id = $2`, [jobId, userId]
    )).rows[0];
    if (!job) throw new NotFoundException('That job is not yours.');
    if (job.is_cancelled || !LIVE.includes(job.service_status)) throw new ConflictException('Location is only shared while the journey is under way.');
    const last = (await this.db.query(`SELECT recorded_at FROM job_location_pings WHERE job_id = $1 ORDER BY recorded_at DESC LIMIT 1`, [jobId])).rows[0];
    if (last && Date.now() - new Date(last.recorded_at).getTime() < MIN_GAP_SECONDS * 1000) {
      throw new HttpException('Too many position updates. Send one every few seconds.', HttpStatus.TOO_MANY_REQUESTS);
    }
    const num = (v: unknown, min: number, max: number) => (v === undefined || v === null || !Number.isFinite(Number(v)) || Number(v) < min || Number(v) > max ? null : Number(v));
    await this.db.query(
      `INSERT INTO job_location_pings (job_id, chauffeur_id, lat, lng, accuracy_m, heading_deg, speed_mps) VALUES ($1,$2,$3,$4,$5,$6,$7)`,
      [jobId, job.chauffeur_id, lat, lng, num(dto.accuracy_m, 0, 100000), num(dto.heading_deg, 0, 360), num(dto.speed_mps, 0, 120)]
    );
    return { recorded: true };
  }

  /**
   * What the customer (or staff) sees: the car's latest position and the journey status, only while it is live and only
   * once the chauffeur has accepted. Never exposes the chauffeur's identity or earlier positions.
   */
  async view(user: { id: string; roles: string[] }, jobId: string) {
    const j = (await this.db.query(
      `SELECT j.id, j.service_status, j.is_cancelled, b.customer_user_id,
              EXISTS (SELECT 1 FROM assignments a WHERE a.job_id = j.id AND a.status = 'acknowledged') AS confirmed
       FROM booking_jobs j JOIN bookings b ON b.id = j.booking_id WHERE j.id = $1`, [jobId]
    )).rows[0];
    const staff = user.roles.some((r) => STAFF_ROLES.includes(r));
    if (!j || (!staff && j.customer_user_id !== user.id)) throw new NotFoundException('Journey not found.');
    const live = !j.is_cancelled && j.confirmed && LIVE.includes(j.service_status);
    if (!live) return { available: false, status: j.service_status, reason: j.confirmed ? 'The journey is not under way.' : 'Tracking starts once your chauffeur is on the way.' };
    const p = (await this.db.query(
      `SELECT lat, lng, heading_deg, speed_mps, recorded_at FROM job_location_pings WHERE job_id = $1 ORDER BY recorded_at DESC LIMIT 1`, [jobId]
    )).rows[0];
    if (!p) return { available: true, status: j.service_status, position: null, reason: 'Waiting for the first position from the chauffeur.' };
    const ageSeconds = Math.max(0, Math.round((Date.now() - new Date(p.recorded_at).getTime()) / 1000));
    return {
      available: true,
      status: j.service_status,
      position: { lat: Number(p.lat), lng: Number(p.lng), headingDeg: p.heading_deg, speedMps: p.speed_mps == null ? null : Number(p.speed_mps), recordedAt: p.recorded_at },
      ageSeconds,
      stale: ageSeconds > FRESH_SECONDS
    };
  }
}
