import { BadRequestException, Injectable, NotFoundException } from '@nestjs/common';
import { DatabaseService } from '../database/database.service';

const REGIONS = ['England', 'Scotland', 'Wales', 'Northern Ireland'];
const KINDS = ['arrival_pickup', 'departure_dropoff'];

const text = (v: any, name: string, max: number, required = true): string | null => {
  const s = typeof v === 'string' ? v.trim() : '';
  if (!s) {
    if (required) throw new BadRequestException(`Enter ${name}.`);
    return null;
  }
  if (s.length > max) throw new BadRequestException(`${name} is too long (up to ${max} characters).`);
  return s;
};
/** Latitude and longitude go together: both empty, or both a valid position. */
const coords = (lat: any, lng: any): { latitude: number | null; longitude: number | null } => {
  const empty = (v: any) => v === undefined || v === null || v === '';
  if (empty(lat) && empty(lng)) return { latitude: null, longitude: null };
  const la = Number(lat), lo = Number(lng);
  if (empty(lat) || empty(lng) || !Number.isFinite(la) || !Number.isFinite(lo) || la < -90 || la > 90 || lo < -180 || lo > 180) {
    throw new BadRequestException('Enter both the latitude (-90 to 90) and the longitude (-180 to 180), or choose the place on the map.');
  }
  return { latitude: Math.round(la * 1e6) / 1e6, longitude: Math.round(lo * 1e6) / 1e6 };
};
const order = (v: any) => (Number.isInteger(v) && v >= 0 && v <= 100000 ? v : 100);

/** UK airports, their terminals, and where passengers are met (arrivals) or dropped (departures). */
@Injectable()
export class AirportsService {
  constructor(private readonly db: DatabaseService) {}

  /** The tree the booking forms use: active airports, each with its active terminals and points. */
  async list(includeInactive = false) {
    const flag = includeInactive ? '' : 'AND active';
    const airports = (await this.db.query(`SELECT * FROM airports WHERE TRUE ${includeInactive ? '' : 'AND active'} ORDER BY sort_order, name`)).rows;
    const terminals = (await this.db.query(`SELECT * FROM airport_terminals WHERE TRUE ${flag} ORDER BY sort_order, name`)).rows;
    const points = (await this.db.query(`SELECT * FROM airport_points WHERE TRUE ${flag} ORDER BY sort_order, name`)).rows;
    return airports.map((a: any) => ({
      id: a.id, code: a.code, name: a.name, city: a.city, region: a.region, postcode: a.postcode, address: a.address, placeId: a.place_id, latitude: a.latitude === null ? null : Number(a.latitude), longitude: a.longitude === null ? null : Number(a.longitude), active: a.active, sortOrder: a.sort_order,
      terminals: terminals.filter((t: any) => t.airport_id === a.id).map((t: any) => ({
        id: t.id, name: t.name, active: t.active, sortOrder: t.sort_order,
        points: points.filter((p: any) => p.terminal_id === t.id).map((p: any) => ({
          id: p.id, kind: p.kind, name: p.name, address: p.address, placeId: p.place_id, instructions: p.instructions, active: p.active, sortOrder: p.sort_order
        }))
      }))
    }));
  }

  /** One point with its airport and terminal, for working out a booking's pickup or drop-off place. */
  async point(id: string) {
    const r = (await this.db.query(
      `SELECT p.*, a.code, a.name AS airport_name, t.name AS terminal_name FROM airport_points p
         JOIN airports a ON a.id = p.airport_id LEFT JOIN airport_terminals t ON t.id = p.terminal_id WHERE p.id = $1 AND p.active AND a.active`, [id]
    )).rows[0];
    if (!r) throw new NotFoundException('That airport point was not found.');
    return { id: r.id, kind: r.kind, name: r.name, address: r.address, placeId: r.place_id, instructions: r.instructions, airportCode: r.code, airportName: r.airport_name, terminalName: r.terminal_name };
  }

  // ----- Admin -----

  async createAirport(b: any, user: any) {
    const code = String(b?.code || '').trim().toUpperCase();
    if (!/^[A-Z]{3,4}$/.test(code)) throw new BadRequestException('The airport code is 3 or 4 letters, for example LHR.');
    if (!REGIONS.includes(b?.region)) throw new BadRequestException('Choose a region.');
    const name = text(b?.name, 'the airport name', 120)!;
    const postcode = text(b?.postcode, 'the postcode', 10, false);
    const pos = coords(b?.latitude, b?.longitude);
    try {
      const r = await this.db.query(
        `INSERT INTO airports (code, name, city, region, postcode, address, place_id, sort_order, latitude, longitude) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10) RETURNING id`,
        [code, name, text(b?.city, 'the city', 80, false), b.region, postcode, text(b?.address, 'the address', 300, false) || `${name}${postcode ? ', ' + postcode : ''}`, text(b?.place_id, 'the place id', 300, false), order(b?.sort_order), pos.latitude, pos.longitude]
      );
      await this.audit(user, 'airport', r.rows[0].id, 'create', null, b);
      return { success: true, id: r.rows[0].id };
    } catch (e: any) {
      if (e.code === '23505') throw new BadRequestException('An airport with that code already exists.');
      throw e;
    }
  }

  async updateAirport(id: string, b: any, user: any) {
    const before = (await this.db.query(`SELECT * FROM airports WHERE id = $1`, [id])).rows[0];
    if (!before) throw new NotFoundException('Airport not found.');
    if (b?.region !== undefined && !REGIONS.includes(b.region)) throw new BadRequestException('Choose a region.');
    const pos = b?.latitude !== undefined || b?.longitude !== undefined ? coords(b?.latitude, b?.longitude) : { latitude: before.latitude, longitude: before.longitude };
    await this.db.query(
      `UPDATE airports SET name = $2, city = $3, region = $4, postcode = $5, address = $6, place_id = $7, active = $8, sort_order = $9, latitude = $10, longitude = $11, updated_at = NOW() WHERE id = $1`,
      [id, b?.name !== undefined ? text(b.name, 'the airport name', 120) : before.name, b?.city !== undefined ? text(b.city, 'the city', 80, false) : before.city,
        b?.region ?? before.region, b?.postcode !== undefined ? text(b.postcode, 'the postcode', 10, false) : before.postcode,
        b?.address !== undefined ? text(b.address, 'the address', 300) : before.address, b?.place_id !== undefined ? text(b.place_id, 'the place id', 300, false) : before.place_id,
        b?.active !== undefined ? !!b.active : before.active, b?.sort_order !== undefined ? order(b.sort_order) : before.sort_order, pos.latitude, pos.longitude]
    );
    await this.audit(user, 'airport', id, 'update', before, b);
    return { success: true };
  }

  async createTerminal(airportId: string, b: any, user: any) {
    if (!(await this.db.query(`SELECT 1 FROM airports WHERE id = $1`, [airportId])).rows.length) throw new NotFoundException('Airport not found.');
    try {
      const r = await this.db.query(`INSERT INTO airport_terminals (airport_id, name, sort_order) VALUES ($1,$2,$3) RETURNING id`, [airportId, text(b?.name, 'the terminal name', 80), order(b?.sort_order)]);
      await this.audit(user, 'airport_terminal', r.rows[0].id, 'create', null, b);
      return { success: true, id: r.rows[0].id };
    } catch (e: any) {
      if (e.code === '23505') throw new BadRequestException('This airport already has a terminal with that name.');
      throw e;
    }
  }

  async updateTerminal(id: string, b: any, user: any) {
    const before = (await this.db.query(`SELECT * FROM airport_terminals WHERE id = $1`, [id])).rows[0];
    if (!before) throw new NotFoundException('Terminal not found.');
    await this.db.query(`UPDATE airport_terminals SET name = $2, active = $3, sort_order = $4 WHERE id = $1`, [id, b?.name !== undefined ? text(b.name, 'the terminal name', 80) : before.name, b?.active !== undefined ? !!b.active : before.active, b?.sort_order !== undefined ? order(b.sort_order) : before.sort_order]);
    await this.audit(user, 'airport_terminal', id, 'update', before, b);
    return { success: true };
  }

  async deleteTerminal(id: string, user: any) {
    const before = (await this.db.query(`DELETE FROM airport_terminals WHERE id = $1 RETURNING *`, [id])).rows[0];
    if (!before) throw new NotFoundException('Terminal not found.');
    await this.audit(user, 'airport_terminal', id, 'delete', before, null);
    return { success: true };
  }

  async createPoint(terminalId: string, b: any, user: any) {
    const t = (await this.db.query(`SELECT id, airport_id FROM airport_terminals WHERE id = $1`, [terminalId])).rows[0];
    if (!t) throw new NotFoundException('Terminal not found.');
    if (!KINDS.includes(b?.kind)) throw new BadRequestException('Choose arrivals pickup or departures drop-off.');
    try {
      const r = await this.db.query(
        `INSERT INTO airport_points (airport_id, terminal_id, kind, name, address, place_id, instructions, sort_order) VALUES ($1,$2,$3,$4,$5,$6,$7,$8) RETURNING id`,
        [t.airport_id, t.id, b.kind, text(b?.name, 'the point name', 120), text(b?.address, 'the address', 300), text(b?.place_id, 'the place id', 300, false), text(b?.instructions, 'the instructions', 500, false), order(b?.sort_order)]
      );
      await this.audit(user, 'airport_point', r.rows[0].id, 'create', null, b);
      return { success: true, id: r.rows[0].id };
    } catch (e: any) {
      if (e.code === '23505') throw new BadRequestException('This terminal already has a point with that name and kind.');
      throw e;
    }
  }

  async updatePoint(id: string, b: any, user: any) {
    const before = (await this.db.query(`SELECT * FROM airport_points WHERE id = $1`, [id])).rows[0];
    if (!before) throw new NotFoundException('Point not found.');
    await this.db.query(
      `UPDATE airport_points SET name = $2, address = $3, place_id = $4, instructions = $5, active = $6, sort_order = $7 WHERE id = $1`,
      [id, b?.name !== undefined ? text(b.name, 'the point name', 120) : before.name, b?.address !== undefined ? text(b.address, 'the address', 300) : before.address,
        b?.place_id !== undefined ? text(b.place_id, 'the place id', 300, false) : before.place_id, b?.instructions !== undefined ? text(b.instructions, 'the instructions', 500, false) : before.instructions,
        b?.active !== undefined ? !!b.active : before.active, b?.sort_order !== undefined ? order(b.sort_order) : before.sort_order]
    );
    await this.audit(user, 'airport_point', id, 'update', before, b);
    return { success: true };
  }

  async deletePoint(id: string, user: any) {
    const before = (await this.db.query(`DELETE FROM airport_points WHERE id = $1 RETURNING *`, [id])).rows[0];
    if (!before) throw new NotFoundException('Point not found.');
    await this.audit(user, 'airport_point', id, 'delete', before, null);
    return { success: true };
  }

  private async audit(user: any, entity: string, id: string, action: string, before: any, after: any) {
    await this.db.query(
      `INSERT INTO audit_events (actor_user_id, actor_role, entity_type, entity_id, action, previous_state, new_state, metadata)
       VALUES ($1, 'admin', $2, $3, $4, $5, $6, '{}'::jsonb)`,
      [user?.id || null, entity, id, action, before ? JSON.stringify(before) : null, after ? JSON.stringify(after) : null]
    );
  }
}
