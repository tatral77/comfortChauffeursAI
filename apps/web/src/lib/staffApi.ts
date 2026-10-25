/** Staff calls through the same-origin gateway, plus London-time helpers (staff type times as London time). */

export async function staffCall(method: string, path: string, body?: unknown) {
  let res: Response;
  try {
    res = await fetch(`/api/proxy/${path}`, {
      method,
      headers: body !== undefined ? { 'Content-Type': 'application/json' } : undefined,
      body: body !== undefined ? JSON.stringify(body) : undefined
    });
  } catch {
    throw new Error('Could not reach the server. Check your connection and try again.');
  }
  const json = await res.json().catch(() => ({}));
  if (!res.ok) {
    const m = json?.error?.message ?? json?.message;
    throw new Error(Array.isArray(m) ? m.join(', ') : m || 'Something went wrong. Please try again.');
  }
  return json;
}

const londonParts = (ms: number) => {
  const p: Record<string, number> = {};
  for (const x of new Intl.DateTimeFormat('en-GB', { timeZone: 'Europe/London', hourCycle: 'h23', year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit' }).formatToParts(new Date(ms))) {
    if (x.type !== 'literal') p[x.type] = Number(x.value);
  }
  return p;
};

/** "2026-12-01T14:30" typed as London time -> ISO instant. Handles summer and winter time. */
export function londonLocalToIso(local: string): string | null {
  const m = /^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2})$/.exec(local || '');
  if (!m) return null;
  const [y, mo, d, h, mi] = m.slice(1).map(Number);
  const wanted = Date.UTC(y, mo - 1, d, h, mi);
  let guess = wanted;
  for (let i = 0; i < 3; i++) {
    const p = londonParts(guess);
    guess += wanted - Date.UTC(p.year, p.month - 1, p.day, p.hour, p.minute);
  }
  return Number.isNaN(guess) ? null : new Date(guess).toISOString();
}

/** ISO instant -> "2026-12-01T14:30" in London time (for a datetime-local box). */
export function isoToLondonLocal(iso?: string | null): string {
  if (!iso) return '';
  const t = Date.parse(iso);
  if (Number.isNaN(t)) return '';
  const p = londonParts(t);
  const two = (n: number) => String(n).padStart(2, '0');
  return `${p.year}-${two(p.month)}-${two(p.day)}T${two(p.hour)}:${two(p.minute)}`;
}

export const penceFromPounds = (v: string) => {
  const n = Number(String(v).replace(/[£,\s]/g, ''));
  return Number.isFinite(n) && n >= 0 ? Math.round(n * 100) : NaN;
};
export const poundsFromPence = (p: unknown) => `£${(Number(p || 0) / 100).toFixed(2)}`;
