import { Injectable, Logger, OnModuleDestroy, OnModuleInit } from '@nestjs/common';
import { DatabaseService } from '../database/database.service';
import { NotificationsService } from './notifications.service';

const WARN_DAYS = 14;
const MAX_PER_RUN = 25;

const VEHICLE_FIELDS: Array<[string, string]> = [
  ['mot_expiry_date', 'MOT'],
  ['insurance_expiry_date', 'Insurance'],
  ['phv_licence_expiry_date', 'PHV licence'],
  ['road_tax_expiry_date', 'Road tax']
];
const CHAUFFEUR_FIELDS: Array<[string, string]> = [
  ['phv_driver_licence_expiry', 'PHV driver licence'],
  ['dvla_driving_licence_expiry', 'Driving licence'],
  ['dbs_check_expiry', 'DBS check'],
  ['medical_check_expiry', 'Medical check']
];

/**
 * Warns the operations staff (in-app and push) when a vehicle or chauffeur document expires within
 * 14 days or has already expired; the chauffeur gets their own reminder. Each item and expiry date is announced once. Disabled with COMPLIANCE_ALERTS=false.
 */
@Injectable()
export class ComplianceAlertsService implements OnModuleInit, OnModuleDestroy {
  private readonly logger = new Logger(ComplianceAlertsService.name);
  private timer: NodeJS.Timeout | null = null;
  private running = false;

  constructor(
    private readonly db: DatabaseService,
    private readonly notifications: NotificationsService
  ) {}

  onModuleInit() {
    if (process.env.COMPLIANCE_ALERTS === 'false') return;
    setTimeout(() => this.runOnce().catch(() => undefined), 60_000).unref();
    this.timer = setInterval(() => this.runOnce().catch(() => undefined), 6 * 60 * 60 * 1000);
    this.timer.unref();
  }

  onModuleDestroy() {
    if (this.timer) clearInterval(this.timer);
  }

  private days(date: unknown): number {
    const d = new Date(date as string);
    const today = new Date();
    today.setHours(0, 0, 0, 0);
    return Math.round((d.getTime() - today.getTime()) / 86400000);
  }

  private dateKey(date: unknown): string {
    const d = new Date(date as string);
    const pad = (n: number) => String(n).padStart(2, '0');
    return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
  }

  /** Returns how many alerts were sent. Safe to call at any time (also used by the "check now" button). */
  async runOnce(): Promise<number> {
    if (this.running) return 0;
    this.running = true;
    let sent = 0;
    try {
      const items: Array<{ key: string; title: string; body: string; route: string; chauffeurId?: string; ownBody?: string }> = [];

      const vehicles = await this.db.query(
        `SELECT id, registration_plate, ${VEHICLE_FIELDS.map((f) => f[0]).join(', ')}
         FROM physical_vehicles WHERE operating_status <> 'decommissioned'`
      );
      for (const v of vehicles.rows) {
        for (const [col, label] of VEHICLE_FIELDS) {
          if (!v[col]) continue;
          const left = this.days(v[col]);
          if (left > WARN_DAYS) continue;
          items.push({
            key: `vehicle:${v.id}:${col}:${this.dateKey(v[col])}`,
            title: left < 0 ? `${label} EXPIRED: ${v.registration_plate}` : `${label} expiring: ${v.registration_plate}`,
            body: left < 0 ? `${label} expired ${-left} day${left === -1 ? '' : 's'} ago. Update the record or take the vehicle off the road.` : `${label} expires in ${left} day${left === 1 ? '' : 's'} (${this.dateKey(v[col])}).`,
            route: `/(admin)/fleet`
          });
        }
      }

      const chauffeurs = await this.db.query(
        `SELECT id, callsign, full_name, ${CHAUFFEUR_FIELDS.map((f) => f[0]).join(', ')}
         FROM chauffeurs WHERE COALESCE(employment_status, 'active') = 'active'`
      );
      for (const c of chauffeurs.rows) {
        for (const [col, label] of CHAUFFEUR_FIELDS) {
          if (!c[col]) continue;
          const left = this.days(c[col]);
          if (left > WARN_DAYS) continue;
          items.push({
            key: `chauffeur:${c.id}:${col}:${this.dateKey(c[col])}`,
            title: left < 0 ? `${label} EXPIRED: ${c.callsign}` : `${label} expiring: ${c.callsign}`,
            body: `${c.full_name}: ${left < 0 ? `expired ${-left} day${left === -1 ? '' : 's'} ago` : `expires in ${left} day${left === 1 ? '' : 's'} (${this.dateKey(c[col])})`}.`,
            route: `/(admin)/fleet`,
            chauffeurId: c.id,
            ownBody: left < 0 ? `Your ${label} expired ${-left} day${left === -1 ? '' : 's'} ago. Please send the renewed document to the office; you cannot be assigned jobs until it is updated.` : `Your ${label} expires in ${left} day${left === 1 ? '' : 's'} (${this.dateKey(c[col])}). Please send the renewed document to the office in good time.`
          });
        }
      }

      // Partner paperwork (licences, insurance, MOT...) that is approved but about to run out.
      const docs = await this.db.query(
        `SELECT d.id, d.document_type, d.expiry_date, COALESCE(p.business_name, c.full_name, 'a partner') AS owner
         FROM compliance_documents d
         LEFT JOIN providers p ON p.id = d.provider_id
         LEFT JOIN chauffeurs c ON c.id = d.chauffeur_id
         WHERE d.status = 'approved' AND d.expiry_date IS NOT NULL AND d.expiry_date <= CURRENT_DATE + ${WARN_DAYS}`
      );
      for (const d of docs.rows) {
        const left = this.days(d.expiry_date);
        const kind = String(d.document_type || 'document').replace(/_/g, ' ');
        items.push({
          key: `document:${d.id}:${this.dateKey(d.expiry_date)}`,
          title: left < 0 ? `Partner document EXPIRED: ${kind}` : `Partner document expiring: ${kind}`,
          body: `${d.owner}: ${left < 0 ? `expired ${-left} day${left === -1 ? '' : 's'} ago` : `expires in ${left} day${left === 1 ? '' : 's'} (${this.dateKey(d.expiry_date)})`}.`,
          route: '/(admin)/partners'
        });
      }

      for (const item of items) {
        if (sent >= MAX_PER_RUN) break;
        const claimed = await this.db.query(
          `INSERT INTO compliance_alerts_sent (alert_key) VALUES ($1) ON CONFLICT (alert_key) DO NOTHING RETURNING alert_key`,
          [item.key]
        );
        if (claimed.rows.length === 0) continue;
        await this.notifications.notifyRoles({ title: item.title, body: item.body, category: 'alert', route: item.route });
        // The chauffeur is told too, so renewals do not wait on the office chasing.
        if (item.chauffeurId) {
          await this.notifications.notifyChauffeur(item.chauffeurId, { title: item.title.replace(/: .*$/, ''), body: item.ownBody || item.body, category: 'alert', route: '/(chauffeur)/account' });
        }
        sent++;
      }
      if (sent) this.logger.log(`Sent ${sent} compliance expiry alert(s).`);
    } catch (err: any) {
      this.logger.warn(`Compliance alert run failed: ${err.message}`);
    } finally {
      this.running = false;
    }
    return sent;
  }
}
