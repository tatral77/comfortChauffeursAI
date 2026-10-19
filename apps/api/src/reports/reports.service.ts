import { Injectable, NotFoundException, BadRequestException } from '@nestjs/common';
import { DatabaseService } from '../database/database.service';

export type ReportName =
  | 'unassigned' | 'quotation-comparison' | 'chauffeur-utilisation' | 'completion' | 'waiting' | 'collections'
  | 'supplier-balances' | 'overdue-remittances' | 'settlements' | 'refunds' | 'ratings' | 'margin';

/** Reports that show money are for finance and administrators only; operational reports are open to operations too. */
export const REPORT_ACCESS: Record<ReportName, 'ops' | 'finance'> = {
  'unassigned': 'ops', 'quotation-comparison': 'ops', 'chauffeur-utilisation': 'ops', 'completion': 'ops', 'waiting': 'ops', 'ratings': 'ops',
  'collections': 'finance', 'supplier-balances': 'finance', 'overdue-remittances': 'finance', 'settlements': 'finance', 'refunds': 'finance', 'margin': 'finance'
};

export interface ReportFilters { from?: string; to?: string; providerId?: string; chauffeurId?: string }
export interface Report { name: ReportName; title: string; definition: string; columns: { key: string; label: string; money?: boolean }[]; rows: Record<string, unknown>[]; totals?: Record<string, number>; generatedAt: string }

const MAX_ROWS = 5000;

/**
 * Read-only reports. Money is integer pence from the source tables or the append-only journal; nothing here writes.
 * Each report states its calculation so a number can be explained.
 */
@Injectable()
export class ReportsService {
  constructor(private readonly db: DatabaseService) {}

  static accessFor(name: string): 'ops' | 'finance' | null { return (REPORT_ACCESS as any)[name] || null; }

  private range(f: ReportFilters, column: string, params: any[]) {
    const out: string[] = [];
    if (f.from) { if (isNaN(Date.parse(f.from))) throw new BadRequestException('"from" is not a valid date.'); params.push(f.from); out.push(`${column} >= $${params.length}`); }
    if (f.to) { if (isNaN(Date.parse(f.to))) throw new BadRequestException('"to" is not a valid date.'); params.push(f.to); out.push(`${column} < $${params.length}`); }
    return out;
  }
  private eq(value: string | undefined, column: string, params: any[]) {
    if (!value) return [];
    if (!/^[0-9a-fA-F-]{8,40}$/.test(value)) throw new BadRequestException('Invalid filter value.');
    params.push(value);
    return [`${column} = $${params.length}`];
  }
  private where(parts: string[]) { return parts.length ? `WHERE ${parts.join(' AND ')}` : ''; }
  private sum(rows: any[], key: string) { return rows.reduce((a, r) => a + Number(r[key] || 0), 0); }

  async run(name: ReportName, f: ReportFilters): Promise<Report> {
    const fn = (this as any)[`r_${name.replace(/-/g, '_')}`];
    if (!fn) throw new NotFoundException('Unknown report.');
    const rep: Report = await fn.call(this, f);
    rep.generatedAt = new Date().toISOString();
    return rep;
  }

  private async r_unassigned(f: ReportFilters): Promise<Report> {
    const p: any[] = [];
    const w = [`j.is_cancelled = false`, `j.dispatch_state IN ('unassigned', 'reassignment_required')`, `j.pickup_at > NOW() - interval '2 hours'`, `b.status <> 'cancelled'`, ...this.range(f, 'j.pickup_at', p)];
    const rows = (await this.db.query(
      `SELECT b.public_reference AS booking, j.id AS job_id, j.pickup_at, j.dispatch_state, j.job_sequence,
              (j.pickup_at - NOW()) < interval '24 hours' AS due_within_24h,
              (j.acknowledgement_due_at IS NOT NULL AND j.acknowledgement_due_at < NOW()) AS acknowledgement_overdue,
              EXISTS (SELECT 1 FROM opportunities o WHERE o.job_id = j.id AND o.status = 'open') AS has_open_opportunity
       FROM booking_jobs j JOIN bookings b ON b.id = j.booking_id ${this.where(w)} ORDER BY j.pickup_at LIMIT ${MAX_ROWS}`, p)).rows;
    return {
      name: 'unassigned', title: 'Unassigned and overdue assignments',
      definition: 'Future (or just started) journeys that are not cancelled and have no chauffeur, or need reassignment. "Due within 24 hours" counts pickup time; "acknowledgement overdue" means an assignment was not confirmed in time.',
      columns: [{ key: 'booking', label: 'Booking' }, { key: 'pickup_at', label: 'Pickup' }, { key: 'dispatch_state', label: 'State' }, { key: 'due_within_24h', label: 'Due in 24h' }, { key: 'acknowledgement_overdue', label: 'Ack overdue' }, { key: 'has_open_opportunity', label: 'Offered to suppliers' }],
      rows, totals: { journeys: rows.length, dueWithin24h: rows.filter((r: any) => r.due_within_24h).length }, generatedAt: ''
    };
  }

  private async r_quotation_comparison(f: ReportFilters): Promise<Report> {
    const p: any[] = [];
    const w = [`q.status <> 'draft'`, ...this.range(f, 'o.created_at', p)];
    if (f.providerId) {
      const pv = this.eq(f.providerId, 'x.provider_id', p);
      w.push(`EXISTS (SELECT 1 FROM supplier_quotations x WHERE x.opportunity_id = o.id AND ${pv[0]})`);
    }
    const rows = (await this.db.query(
      `SELECT b.public_reference AS booking, o.id AS opportunity_id, o.status AS opportunity_status, COUNT(q.id)::int AS quotations,
              MIN(q.total_price_pence)::bigint AS lowest_pence, MAX(q.total_price_pence)::bigint AS highest_pence, ROUND(AVG(q.total_price_pence))::bigint AS average_pence,
              MAX(q.total_price_pence) FILTER (WHERE q.id = o.awarded_quotation_id)::bigint AS awarded_pence,
              (SELECT p.business_name FROM providers p WHERE p.id = o.awarded_provider_id) AS awarded_to
       FROM opportunities o JOIN booking_jobs j ON j.id = o.job_id JOIN bookings b ON b.id = j.booking_id JOIN supplier_quotations q ON q.opportunity_id = o.id
       ${this.where(w)} GROUP BY b.public_reference, o.id ORDER BY o.created_at DESC LIMIT ${MAX_ROWS}`, p)).rows;
    return {
      name: 'quotation-comparison', title: 'Supplier quotation comparison',
      definition: 'Per opportunity: how many quotations (VAT-inclusive totals) were received, the lowest, highest and average, and what was awarded. Staff only: suppliers never see competing prices.',
      columns: [{ key: 'booking', label: 'Booking' }, { key: 'opportunity_status', label: 'Status' }, { key: 'quotations', label: 'Quotes' }, { key: 'lowest_pence', label: 'Lowest', money: true }, { key: 'highest_pence', label: 'Highest', money: true }, { key: 'average_pence', label: 'Average', money: true }, { key: 'awarded_pence', label: 'Awarded', money: true }, { key: 'awarded_to', label: 'Awarded to' }],
      rows, generatedAt: ''
    };
  }

  private async r_chauffeur_utilisation(f: ReportFilters): Promise<Report> {
    const p: any[] = [];
    const w = [`j.is_cancelled = false`, ...this.range(f, 'j.pickup_at', p)];
    const cw = this.eq(f.chauffeurId, 'c.id', p);
    const rows = (await this.db.query(
      `SELECT c.callsign, c.full_name, COUNT(j.id)::int AS journeys, COUNT(j.id) FILTER (WHERE j.service_status = 'completed')::int AS completed,
              ROUND(COALESCE(SUM(EXTRACT(EPOCH FROM (j.requested_dropoff_at - j.pickup_at))) / 3600, 0)::numeric, 1) AS booked_hours
       FROM chauffeurs c LEFT JOIN booking_jobs j ON j.assigned_chauffeur_id = c.id AND ${w.join(' AND ')}
       ${this.where(cw)} GROUP BY c.id ORDER BY journeys DESC, c.callsign LIMIT ${MAX_ROWS}`, p)).rows;
    return {
      name: 'chauffeur-utilisation', title: 'Chauffeur utilisation',
      definition: 'Journeys currently assigned to each company chauffeur in the period, and booked hours (requested drop-off minus pickup). Cancelled journeys are excluded.',
      columns: [{ key: 'callsign', label: 'Callsign' }, { key: 'full_name', label: 'Name' }, { key: 'journeys', label: 'Journeys' }, { key: 'completed', label: 'Completed' }, { key: 'booked_hours', label: 'Booked hours' }],
      rows, totals: { journeys: this.sum(rows, 'journeys') }, generatedAt: ''
    };
  }

  private async r_completion(f: ReportFilters): Promise<Report> {
    const p: any[] = [];
    const w = this.range(f, 'j.pickup_at', p);
    const rows = (await this.db.query(
      `SELECT to_char(date_trunc('month', j.pickup_at), 'YYYY-MM') AS month, COUNT(*)::int AS journeys,
              COUNT(*) FILTER (WHERE j.service_status = 'completed')::int AS completed,
              COUNT(*) FILTER (WHERE j.is_cancelled OR j.service_status = 'cancelled')::int AS cancelled,
              COUNT(*) FILTER (WHERE j.service_status = 'no_show')::int AS no_show
       FROM booking_jobs j ${this.where(w)} GROUP BY 1 ORDER BY 1 DESC LIMIT 120`, p)).rows
      .map((r: any) => ({ ...r, completion_rate_pct: r.journeys ? Math.round((r.completed / r.journeys) * 1000) / 10 : 0, cancellation_rate_pct: r.journeys ? Math.round((r.cancelled / r.journeys) * 1000) / 10 : 0 }));
    return {
      name: 'completion', title: 'Completion and cancellation rates',
      definition: 'By pickup month, every journey counts once. Completion rate = completed / all journeys; cancellation rate = cancelled / all journeys. Future journeys lower the completion rate until they are done.',
      columns: [{ key: 'month', label: 'Month' }, { key: 'journeys', label: 'Journeys' }, { key: 'completed', label: 'Completed' }, { key: 'cancelled', label: 'Cancelled' }, { key: 'no_show', label: 'No-show' }, { key: 'completion_rate_pct', label: 'Completed %' }, { key: 'cancellation_rate_pct', label: 'Cancelled %' }],
      rows, generatedAt: ''
    };
  }

  private async r_waiting(f: ReportFilters): Promise<Report> {
    const p: any[] = [];
    const w = [`s.status <> 'active'`, ...this.range(f, 's.started_at', p)];
    const rows = (await this.db.query(
      `SELECT b.public_reference AS booking, s.started_at, s.billable_minutes, s.status, s.waived,
              s.customer_charge_pence::bigint AS customer_charge_pence, s.supplier_compensation_pence::bigint AS supplier_compensation_pence
       FROM waiting_sessions s JOIN booking_jobs j ON j.id = s.job_id JOIN bookings b ON b.id = j.booking_id ${this.where(w)} ORDER BY s.started_at DESC LIMIT ${MAX_ROWS}`, p)).rows;
    return {
      name: 'waiting', title: 'Waiting duration and revenue',
      definition: 'Closed waiting sessions. Billable minutes are after the free allowance. Customer charge is what the rules produced (or the approved correction); waived sessions count zero.',
      columns: [{ key: 'booking', label: 'Booking' }, { key: 'started_at', label: 'Started' }, { key: 'billable_minutes', label: 'Billable min' }, { key: 'status', label: 'Status' }, { key: 'customer_charge_pence', label: 'Customer charge', money: true }, { key: 'supplier_compensation_pence', label: 'Supplier pay', money: true }],
      rows, totals: { billableMinutes: this.sum(rows, 'billable_minutes'), customerChargePence: this.sum(rows.filter((r: any) => !r.waived), 'customer_charge_pence'), supplierCompensationPence: this.sum(rows, 'supplier_compensation_pence') }, generatedAt: ''
    };
  }

  private async r_collections(f: ReportFilters): Promise<Report> {
    const p: any[] = [];
    const w = [...this.range(f, 'd.collected_on', p), ...this.eq(f.providerId, 'd.provider_id', p)];
    const rows = (await this.db.query(
      `SELECT COALESCE(pr.business_name, 'Company') AS holder, d.method, d.status, COUNT(*)::int AS collections, SUM(d.amount_pence)::bigint AS amount_pence
       FROM collection_declarations d LEFT JOIN providers pr ON pr.id = d.provider_id ${this.where(w)} GROUP BY 1, 2, 3 ORDER BY 1, 2, 3`, p)).rows;
    const cp: any[] = [];
    const cw = [`t.status = 'succeeded'`, ...this.range(f, 't.created_at', cp)];
    const co = f.providerId ? [] : (await this.db.query(
      `SELECT 'Company' AS holder, COALESCE(t.method, 'card') AS method, 'received' AS status, COUNT(*)::int AS collections, SUM(t.amount_pence)::bigint AS amount_pence
       FROM payment_transactions t ${this.where(cw)} GROUP BY 1, 2`, cp)).rows;
    const all = [...co, ...rows];
    return {
      name: 'collections', title: 'Customer collections by holder and method',
      definition: 'Money customers paid, grouped by who holds it (the company, or a supplier that collected it) and the method. Supplier collections count in balances only once verified by finance.',
      columns: [{ key: 'holder', label: 'Holder' }, { key: 'method', label: 'Method' }, { key: 'status', label: 'Status' }, { key: 'collections', label: 'Count' }, { key: 'amount_pence', label: 'Amount', money: true }],
      rows: all, totals: { amountPence: this.sum(all, 'amount_pence') }, generatedAt: ''
    };
  }

  private async r_supplier_balances(f: ReportFilters): Promise<Report> {
    const p: any[] = [];
    const w = [`po.party_type = 'supplier'`, ...this.eq(f.providerId, 'po.party_id', p)];
    const rows = (await this.db.query(
      `SELECT pr.business_name AS supplier,
              COALESCE(SUM(CASE WHEN po.account = 'supplier_earnings_payable' THEN CASE po.direction WHEN 'credit' THEN po.amount_pence ELSE -po.amount_pence END END), 0)::bigint AS company_owes_supplier_pence,
              COALESCE(SUM(CASE WHEN po.account = 'supplier_funds_owed' THEN CASE po.direction WHEN 'debit' THEN po.amount_pence ELSE -po.amount_pence END END), 0)::bigint AS supplier_owes_company_pence
       FROM journal_postings po JOIN providers pr ON pr.id = po.party_id ${this.where(w)} GROUP BY pr.id ORDER BY pr.business_name LIMIT ${MAX_ROWS}`, p)).rows
      .map((r: any) => {
        const net = Number(r.company_owes_supplier_pence) - Number(r.supplier_owes_company_pence);
        return { ...r, net_pence: Math.abs(net), position: net > 0 ? 'Company owes supplier' : net < 0 ? 'Supplier owes company' : 'Settled' };
      });
    return {
      name: 'supplier-balances', title: 'Supplier amounts receivable and payable',
      definition: 'From the journal. "Company owes supplier" = earnings, waiting pay and credits less payments made. "Supplier owes company" = verified customer money the supplier holds less remittances. The net position is spelled out in words; unverified collections are not included.',
      columns: [{ key: 'supplier', label: 'Supplier' }, { key: 'company_owes_supplier_pence', label: 'Company owes', money: true }, { key: 'supplier_owes_company_pence', label: 'Supplier owes', money: true }, { key: 'position', label: 'Position' }, { key: 'net_pence', label: 'Net', money: true }],
      rows, totals: { companyOwesPence: this.sum(rows, 'company_owes_supplier_pence'), supplierOwesPence: this.sum(rows, 'supplier_owes_company_pence') }, generatedAt: ''
    };
  }

  private async r_overdue_remittances(f: ReportFilters): Promise<Report> {
    const p: any[] = [];
    const w = [`s.status = 'pending'`, `s.direction = 'supplier_pays_company'`, `s.due_at < NOW()`, ...this.eq(f.providerId, 's.provider_id', p)];
    const rows = (await this.db.query(
      `SELECT s.reference, pr.business_name AS supplier, s.amount_pence::bigint AS amount_pence, s.due_at, GREATEST(0, FLOOR(EXTRACT(EPOCH FROM (NOW() - s.due_at)) / 86400))::int AS days_overdue
       FROM supplier_settlements s JOIN providers pr ON pr.id = s.provider_id ${this.where(w)} ORDER BY s.due_at LIMIT ${MAX_ROWS}`, p)).rows;
    return {
      name: 'overdue-remittances', title: 'Overdue remittances',
      definition: 'Requests for a supplier to pay money it holds that are still pending after their due date.',
      columns: [{ key: 'reference', label: 'Reference' }, { key: 'supplier', label: 'Supplier' }, { key: 'amount_pence', label: 'Amount', money: true }, { key: 'due_at', label: 'Due' }, { key: 'days_overdue', label: 'Days overdue' }],
      rows, totals: { amountPence: this.sum(rows, 'amount_pence') }, generatedAt: ''
    };
  }

  private async r_settlements(f: ReportFilters): Promise<Report> {
    const p: any[] = [];
    const w = [...this.range(f, 's.created_at', p), ...this.eq(f.providerId, 's.provider_id', p)];
    const rows = (await this.db.query(
      `SELECT s.reference, pr.business_name AS supplier, s.direction, s.method, s.status, s.amount_pence::bigint AS amount_pence, s.created_at, s.completed_at, s.external_reference
       FROM supplier_settlements s JOIN providers pr ON pr.id = s.provider_id ${this.where(w)} ORDER BY s.created_at DESC LIMIT ${MAX_ROWS}`, p)).rows;
    return {
      name: 'settlements', title: 'Settlement history',
      definition: 'Every settlement request and payment between the company and suppliers, completed or not, newest first.',
      columns: [{ key: 'reference', label: 'Reference' }, { key: 'supplier', label: 'Supplier' }, { key: 'direction', label: 'Direction' }, { key: 'method', label: 'Method' }, { key: 'status', label: 'Status' }, { key: 'amount_pence', label: 'Amount', money: true }, { key: 'created_at', label: 'Created' }, { key: 'completed_at', label: 'Completed' }],
      rows, totals: { completedPence: this.sum(rows.filter((r: any) => r.status === 'completed'), 'amount_pence') }, generatedAt: ''
    };
  }

  private async r_refunds(f: ReportFilters): Promise<Report> {
    const p: any[] = [];
    const w = this.range(f, 'r.created_at', p);
    const rows = (await this.db.query(
      `SELECT b.public_reference AS booking, r.method, r.status, r.amount_pence::bigint AS amount_pence, r.created_at, r.processed_at, r.failure_reason
       FROM refunds r JOIN bookings b ON b.id = r.booking_id ${this.where(w)} ORDER BY r.created_at DESC LIMIT ${MAX_ROWS}`, p)).rows;
    return {
      name: 'refunds', title: 'Refund history',
      definition: 'Every refund attempt by original money origin. Only succeeded refunds count towards the total; pending and failed ones do not.',
      columns: [{ key: 'booking', label: 'Booking' }, { key: 'method', label: 'Method' }, { key: 'status', label: 'Status' }, { key: 'amount_pence', label: 'Amount', money: true }, { key: 'created_at', label: 'Requested' }, { key: 'failure_reason', label: 'Failure' }],
      rows, totals: { succeededPence: this.sum(rows.filter((r: any) => r.status === 'succeeded'), 'amount_pence') }, generatedAt: ''
    };
  }

  private async r_ratings(f: ReportFilters): Promise<Report> {
    const p: any[] = [];
    const w = [`r.status = 'published'`, ...this.range(f, 'r.created_at', p), ...this.eq(f.chauffeurId, 'r.chauffeur_id', p), ...this.eq(f.providerId, 'r.provider_id', p)];
    const rows = (await this.db.query(
      `SELECT COALESCE(c.callsign, 'Supplier') AS chauffeur, COUNT(*)::int AS ratings, ROUND(AVG(r.rating)::numeric, 2) AS average,
              COUNT(*) FILTER (WHERE r.rating <= 2)::int AS low_ratings, COUNT(*) FILTER (WHERE r.comment IS NOT NULL AND r.comment <> '')::int AS with_comment
       FROM customer_reviews r LEFT JOIN chauffeurs c ON c.id = r.chauffeur_id ${this.where(w)} GROUP BY 1 ORDER BY average ASC LIMIT ${MAX_ROWS}`, p)).rows;
    return {
      name: 'ratings', title: 'Customer ratings',
      definition: 'Published reviews only (withdrawn and hidden ones are excluded). Average of the overall star rating.',
      columns: [{ key: 'chauffeur', label: 'Chauffeur' }, { key: 'ratings', label: 'Ratings' }, { key: 'average', label: 'Average' }, { key: 'low_ratings', label: '1-2 stars' }, { key: 'with_comment', label: 'With comment' }],
      rows, generatedAt: ''
    };
  }

  private async r_margin(f: ReportFilters): Promise<Report> {
    const p: any[] = [];
    const w = [`b.status IN ('confirmed', 'partially_cancelled')`, ...this.range(f, 'b.created_at', p)];
    const rows = (await this.db.query(
      `SELECT b.public_reference AS booking, b.created_at,
              (q.total_pence - q.vat_pence)::bigint AS revenue_ex_vat_pence,
              COALESCE((SELECT SUM(CASE po.direction WHEN 'debit' THEN po.amount_pence ELSE -po.amount_pence END) FROM journal_postings po JOIN journal_entries e ON e.id = po.entry_id
                        WHERE e.booking_id = b.id AND po.account = 'supplier_cost'), 0)::bigint AS supplier_cost_pence
       FROM bookings b JOIN quote_versions q ON q.id = b.assigned_quote_version_id ${this.where(w)} ORDER BY b.created_at DESC LIMIT ${MAX_ROWS}`, p)).rows
      .map((r: any) => ({ ...r, margin_pence: Number(r.revenue_ex_vat_pence) - Number(r.supplier_cost_pence), margin_pct: Number(r.revenue_ex_vat_pence) ? Math.round(((Number(r.revenue_ex_vat_pence) - Number(r.supplier_cost_pence)) / Number(r.revenue_ex_vat_pence)) * 1000) / 10 : 0 }));
    return {
      name: 'margin', title: 'Gross customer revenue, supplier costs and margin',
      definition: 'Revenue = the accepted customer quotation total less VAT. Supplier cost = net of "supplier_cost" postings in the journal for that booking (reversals reduce it); bookings run by company chauffeurs have no supplier cost, so their margin is the whole revenue and driver pay is NOT deducted. Margin = revenue - supplier cost; margin % = margin / revenue. Waiting charges and refunds are reported separately and are not in this figure.',
      columns: [{ key: 'booking', label: 'Booking' }, { key: 'revenue_ex_vat_pence', label: 'Revenue ex VAT', money: true }, { key: 'supplier_cost_pence', label: 'Supplier cost', money: true }, { key: 'margin_pence', label: 'Margin', money: true }, { key: 'margin_pct', label: 'Margin %' }],
      rows, totals: { revenuePence: this.sum(rows, 'revenue_ex_vat_pence'), supplierCostPence: this.sum(rows, 'supplier_cost_pence'), marginPence: this.sum(rows, 'margin_pence') }, generatedAt: ''
    };
  }

  /** CSV safe to open in a spreadsheet: values that start with = + - @ are neutralised. Money is written as pounds. */
  toCsv(rep: Report): string {
    const esc = (v: unknown, money?: boolean) => {
      if (v === null || v === undefined) return '';
      let s = money && v !== '' ? (Number(v) / 100).toFixed(2) : v instanceof Date ? v.toISOString() : String(v);
      if (/^[=+\-@\t\r]/.test(s) && !(money && /^-?\d+(\.\d+)?$/.test(s))) s = `'${s}`;
      return /[",\n\r]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
    };
    const lines = [rep.columns.map((c) => esc(c.label)).join(',')];
    for (const r of rep.rows) lines.push(rep.columns.map((c) => esc((r as any)[c.key], c.money)).join(','));
    return lines.join('\n') + '\n';
  }
}
