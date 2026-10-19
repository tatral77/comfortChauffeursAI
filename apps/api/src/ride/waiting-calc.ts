/**
 * Waiting charge arithmetic. Whole seconds in, whole minutes and whole pence out. No floating point.
 * Customer charge and supplier compensation use separate hourly rates; only the customer charge has a cap.
 */
export interface WaitingRule {
  free_allowance_minutes: number;
  allowance_scope: 'per_job' | 'per_session';
  customer_rate_pence_per_hour: number;
  supplier_rate_pence_per_hour: number;
  billing_increment_minutes: number;
  rounding: 'up' | 'nearest' | 'down';
  max_customer_charge_pence: number | null;
  requires_approval: boolean;
  version?: number;
}

export interface WaitedSession {
  id: string;
  duration_seconds: number;
  waived?: boolean;
}

export interface WaitedResult {
  id: string;
  allowance_applied_minutes: number;
  billable_minutes: number;
  customer_charge_pence: number;
  supplier_compensation_pence: number;
}

/** pence = minutes x (pence per hour) / 60, rounded half up, integers only. */
export function pencePerMinutes(minutes: number, ratePenceHour: number): number {
  return Math.floor((minutes * ratePenceHour + 30) / 60);
}

/** Sessions must be passed in the order they happened. */
export function computeWaiting(rule: WaitingRule, sessions: WaitedSession[]): WaitedResult[] {
  const allowanceSeconds = rule.free_allowance_minutes * 60;
  const incSeconds = rule.billing_increment_minutes * 60;
  let remaining = allowanceSeconds;
  let customerSoFar = 0;
  const out: WaitedResult[] = [];

  for (const s of sessions) {
    if (s.waived) {
      out.push({ id: s.id, allowance_applied_minutes: 0, billable_minutes: 0, customer_charge_pence: 0, supplier_compensation_pence: 0 });
      continue;
    }
    const pool = rule.allowance_scope === 'per_job' ? remaining : allowanceSeconds;
    const used = Math.min(pool, s.duration_seconds);
    if (rule.allowance_scope === 'per_job') remaining -= used;
    const over = s.duration_seconds - used;

    let units: number;
    if (rule.rounding === 'up') units = Math.ceil(over / incSeconds);
    else if (rule.rounding === 'down') units = Math.floor(over / incSeconds);
    else units = Math.floor((2 * over + incSeconds) / (2 * incSeconds));
    const billable = units * rule.billing_increment_minutes;

    let customer = pencePerMinutes(billable, rule.customer_rate_pence_per_hour);
    if (rule.max_customer_charge_pence != null) customer = Math.max(0, Math.min(customer, rule.max_customer_charge_pence - customerSoFar));
    customerSoFar += customer;

    out.push({
      id: s.id,
      allowance_applied_minutes: Math.floor(used / 60),
      billable_minutes: billable,
      customer_charge_pence: customer,
      supplier_compensation_pence: pencePerMinutes(billable, rule.supplier_rate_pence_per_hour)
    });
  }
  return out;
}
