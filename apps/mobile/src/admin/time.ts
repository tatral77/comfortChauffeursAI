/** "2026-12-01" and "14:30" typed as London time, as an ISO instant. Returns null when the text is not a real date and time. */
export function londonToIso(date: string, time: string): string | null {
  const d = /^(\d{4})-(\d{2})-(\d{2})$/.exec(date.trim());
  const t = /^(\d{1,2}):(\d{2})$/.exec(time.trim());
  if (!d || !t) return null;
  const [y, m, dd, hh, mm] = [Number(d[1]), Number(d[2]), Number(d[3]), Number(t[1]), Number(t[2])];
  if (m < 1 || m > 12 || dd < 1 || dd > 31 || hh > 23 || mm > 59) return null;
  const wanted = Date.UTC(y, m - 1, dd, hh, mm);
  const asLondon = (ms: number) => {
    const p = new Intl.DateTimeFormat('en-GB', { timeZone: 'Europe/London', hour12: false, year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit' }).formatToParts(new Date(ms));
    const g = (k: string) => Number(p.find((x) => x.type === k)?.value);
    return Date.UTC(g('year'), g('month') - 1, g('day'), g('hour') % 24, g('minute'));
  };
  let guess = wanted - (asLondon(wanted) - wanted);
  guess = wanted - (asLondon(guess) - guess);
  const back = new Date(guess);
  return Number.isNaN(back.getTime()) ? null : back.toISOString();
}

export function isoToLondonParts(iso: string): { date: string; time: string } {
  const p = new Intl.DateTimeFormat('en-GB', { timeZone: 'Europe/London', hour12: false, year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit' }).formatToParts(new Date(iso));
  const g = (k: string) => p.find((x) => x.type === k)?.value || '';
  return { date: `${g('year')}-${g('month')}-${g('day')}`, time: `${g('hour')}:${g('minute')}` };
}
