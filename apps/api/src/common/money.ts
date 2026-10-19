/**
 * Money is always whole pence (integers). These helpers do percentage maths with integers only (BigInt),
 * so results never depend on floating-point rounding. Rounding is half-up (0.5 pence rounds away from zero).
 */

export const isPence = (v: unknown): v is number => typeof v === 'number' && Number.isSafeInteger(v);

export function assertPence(v: unknown, what = 'amount'): number {
  if (!isPence(v)) throw new Error(`${what} must be a whole number of pence`);
  return v;
}

/** "12.5" or 12.5 (percent) to basis points (1250). Accepts at most two decimal places. */
export function percentToBasisPoints(percent: string | number): number {
  const s = String(percent).trim();
  const m = /^(-?)(\d+)(?:\.(\d{1,2}))?$/.exec(s);
  if (!m) throw new Error(`Invalid percentage: ${s}`);
  const bp = parseInt(m[2], 10) * 100 + parseInt((m[3] || '').padEnd(2, '0') || '0', 10);
  return m[1] ? -bp : bp;
}

/** pence * basisPoints / 10000, rounded half-up, integers only. percentOfPence(1000, 2000) is 20% of £10.00 = 200. */
export function percentOfPence(pence: number, basisPoints: number): number {
  assertPence(pence);
  assertPence(basisPoints, 'basis points');
  const n = BigInt(pence) * BigInt(basisPoints);
  const d = 10000n;
  const neg = n < 0n;
  const abs = neg ? -n : n;
  const q = (abs * 2n + d) / (d * 2n);
  return Number(neg ? -q : q);
}

/** Splits an amount into parts in the given proportions; the parts always add up to the total exactly. */
export function allocatePence(total: number, weights: number[]): number[] {
  assertPence(total);
  const sum = weights.reduce((a, b) => a + b, 0);
  if (sum <= 0) throw new Error('weights must add up to more than zero');
  const out = weights.map((w) => Math.floor((total * w) / sum));
  let rest = total - out.reduce((a, b) => a + b, 0);
  for (let i = 0; rest > 0; i = (i + 1) % out.length, rest--) out[i] += 1;
  return out;
}

/** "£1,234.50" for display only. Never parse this back into money. */
export function formatGbp(pence: number): string {
  assertPence(pence);
  const neg = pence < 0;
  const abs = Math.abs(pence);
  const pounds = Math.floor(abs / 100).toString().replace(/\B(?=(\d{3})+(?!\d))/g, ',');
  return `${neg ? '-' : ''}£${pounds}.${String(abs % 100).padStart(2, '0')}`;
}

/** "220.50" (what a person types) to pence, without floating-point maths. */
export function poundsStringToPence(input: string): number {
  const m = /^(-?)(\d+)(?:\.(\d{1,2}))?$/.exec(input.trim());
  if (!m) throw new Error(`Invalid amount: ${input}`);
  const p = parseInt(m[2], 10) * 100 + parseInt((m[3] || '').padEnd(2, '0') || '0', 10);
  return m[1] ? -p : p;
}
