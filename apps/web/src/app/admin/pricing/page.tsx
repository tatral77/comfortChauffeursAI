'use client';

import React, { useCallback, useEffect, useState } from 'react';
import { useDialogs } from '@/components/DialogProvider';
import { staffCall } from '@/lib/staffApi';
import { getStoredUser } from '@/lib/auth';
import ServiceRatesPanel from '@/components/admin/ServiceRatesPanel';

const SERVICES: [string, string][] = [
  ['point-to-point', 'Point to point'],
  ['airport-pickup', 'Airport pickup'],
  ['airport-dropoff', 'Airport drop-off'],
  ['hourly-hire', 'Hourly hire']
];

const box: React.CSSProperties = { backgroundColor: 'var(--color-surface)', border: '1px solid var(--color-border)', padding: 20, marginBottom: 24 };
const inp: React.CSSProperties = { width: '100%', padding: '8px 10px', backgroundColor: 'rgba(255,255,255,0.03)', border: '1px solid var(--color-border)', color: '#FFF', fontSize: '0.95rem' };
const lab: React.CSSProperties = { display: 'block', fontSize: '0.72rem', color: 'var(--color-text-muted)', textTransform: 'uppercase', marginBottom: 4 };
const th: React.CSSProperties = { padding: '10px 12px', color: 'var(--color-gold)', textAlign: 'left', fontSize: '0.8rem' };
const td: React.CSSProperties = { padding: '10px 12px', color: '#E5E7EB', fontSize: '0.88rem', borderTop: '1px solid rgba(255,255,255,0.06)' };

const pounds = (p: number | null | undefined) => (p === null || p === undefined ? '' : (p / 100).toFixed(2));
const toPence = (s: string) => Math.round((parseFloat(s) || 0) * 100);
/** A code from the name: lower-case words joined by underscores, starting with a letter, and not already used. */
const makeCode = (name: string, used: string[]) => {
  let base = name.toLowerCase().replace(/[^a-z0-9]+/g, '_').replace(/^_+|_+$/g, '');
  if (!/^[a-z]/.test(base)) base = base ? `charge_${base}` : '';
  base = base.slice(0, 34).replace(/_+$/, '');
  if (!base) return '';
  let code = base, n = 2;
  while (used.includes(code)) code = `${base}_${n++}`;
  return code;
};
const today = () => new Date().toISOString().slice(0, 10);

type Rate = Record<string, any>;

export default function PricingPage() {
  const dlg = useDialogs();
  const [isAdmin, setIsAdmin] = useState(false);
  // Read after the page loads in the browser: the signed-in user is not known while the page is first built.
  useEffect(() => { setIsAdmin(!!getStoredUser()?.roles?.includes('admin')); }, []);
  const [vehicles, setVehicles] = useState<Rate[]>([]);
  const [charges, setCharges] = useState<Rate[]>([]);
  const [editing, setEditing] = useState<string | null>(null);
  const [form, setForm] = useState<Record<string, string>>({});
  const [charge, setCharge] = useState<Rate | null>(null);
  const [busy, setBusy] = useState(false);
  const [vat, setVat] = useState<{ ratePercent: string; taxable: Record<string, boolean> }>({ ratePercent: '20', taxable: {} });

  const load = useCallback(async () => {
    try {
      setVehicles(await staffCall('GET', 'admin/pricing/vehicles'));
      setCharges(await staffCall('GET', 'admin/pricing/charges'));
      const v = await staffCall('GET', 'admin/pricing/vat');
      setVat({ ratePercent: String(v.ratePercent), taxable: v.taxable || {} });
    } catch (e: any) {
      dlg.notify(e.message || 'Could not load pricing.', 'error');
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  useEffect(() => { load(); }, [load]);

  const startEdit = (v: Rate) => {
    setEditing(v.vehicle_id);
    setForm({
      perMile: pounds(v.per_mile_pence), hourly: pounds(v.hourly_rate_pence), waiting: pounds(v.waiting_rate_per_hour_pence),
      minHours: String(v.minimum_hours ?? 3), emptyPct: String(v.empty_return_percent ?? 50), freeMin: String(v.waiting_free_minutes ?? 45),
      stepMin: String(v.waiting_increment_minutes ?? 15), inclMiles: String(v.included_miles_per_hour ?? 10), from: today()
    });
  };

  // What the entered rates would give, before and after VAT, so a typing slip is obvious before saving.
  const vatRate = Number(vat.ratePercent) || 0;
  const preview = () => {
    const pm = toPence(form.perMile), pct = Number(form.emptyPct) || 0;
    const oneWay17 = Math.round(17 * pm + (17 * pm * pct) / 100);
    const both55 = Math.round(110 * pm);
    const hire = Math.max(Number(form.minHours) || 3, 3) * toPence(form.hourly);
    const inc = (n: number) => Math.round(n * (1 + vatRate / 100));
    return { oneWay17, both55, hire, inc };
  };

  const saveRate = async () => {
    setBusy(true);
    try {
      await staffCall('PUT', `admin/pricing/vehicles/${editing}`, {
        per_mile_pence: toPence(form.perMile), hourly_rate_pence: toPence(form.hourly), waiting_rate_per_hour_pence: toPence(form.waiting),
        minimum_hours: Number(form.minHours), empty_return_percent: Number(form.emptyPct), waiting_free_minutes: Number(form.freeMin),
        waiting_increment_minutes: Number(form.stepMin), included_miles_per_hour: Number(form.inclMiles), effective_from: form.from
      });
      dlg.notify(form.from > today() ? `New rates saved. They start on ${form.from}.` : 'New rates saved and in use now.', 'success');
      setEditing(null);
      await load();
    } catch (e: any) {
      dlg.notify(e.message || 'Could not save.', 'error');
    } finally { setBusy(false); }
  };

  const saveVat = async () => {
    setBusy(true);
    try {
      await staffCall('PUT', 'admin/pricing/vat', { ratePercent: Number(vat.ratePercent), taxable: vat.taxable });
      dlg.notify('VAT settings saved.', 'success');
      await load();
    } catch (e: any) {
      dlg.notify(e.message || 'Could not save.', 'error');
    } finally { setBusy(false); }
  };

  const blankCharge = (): Rate => ({ code: '', name: '', description: '', charge_type: 'fixed', charged_when: 'booking', airports: '', amount: '', percent: '', service_types: [], mandatory: false, window_start: '', window_end: '', active: true, effective_from: today(), effective_to: '', sort_order: 100, isNew: true });
  const editCharge = (c: Rate) => setCharge({ ...c, charged_when: c.charged_when || 'booking', airports: (c.airport_codes || []).join(', '), amount: pounds(c.amount_pence), percent: String(c.percent ?? ''), window_start: (c.window_start || '').slice(0, 5), window_end: (c.window_end || '').slice(0, 5), effective_from: String(c.effective_from).slice(0, 10), effective_to: c.effective_to ? String(c.effective_to).slice(0, 10) : '' });

  const saveCharge = async () => {
    if (!charge) return;
    setBusy(true);
    const body = {
      code: charge.code, name: charge.name, description: charge.description || undefined, charge_type: charge.charge_type,
      charged_when: charge.charged_when === 'after_trip' ? 'after_trip' : 'booking',
      airport_codes: String(charge.airports || '').split(/[\s,]+/).filter(Boolean),
      amount_pence: toPence(String(charge.amount || '0')), percent: Number(charge.percent) || 0, service_types: charge.service_types,
      mandatory: !!charge.mandatory, window_start: charge.window_start || undefined, window_end: charge.window_end || undefined,
      active: !!charge.active, effective_from: charge.effective_from || undefined, effective_to: charge.effective_to || undefined, sort_order: Number(charge.sort_order) || 100
    };
    try {
      if (charge.isNew) await staffCall('POST', 'admin/pricing/charges', body);
      else await staffCall('PUT', `admin/pricing/charges/${charge.id}`, body);
      dlg.notify('Charge saved.', 'success');
      setCharge(null);
      await load();
    } catch (e: any) {
      dlg.notify(e.message || 'Could not save.', 'error');
    } finally { setBusy(false); }
  };

  const removeCharge = async (c: Rate) => {
    if (!(await dlg.confirm({ title: `Delete "${c.name}"?`, message: 'Existing quotations and bookings keep the price they were given. Switch the charge off instead if you may need it again.', confirmLabel: 'Delete', danger: true }))) return;
    try { await staffCall('DELETE', `admin/pricing/charges/${c.id}`); await load(); } catch (e: any) { dlg.notify(e.message || 'Could not delete.', 'error'); }
  };

  const f = (k: string, label: string, step = '0.01') => (
    <div><label style={lab}>{label}</label><input style={inp} type="number" min="0" step={step} value={form[k] ?? ''} onChange={(e) => setForm({ ...form, [k]: e.target.value })} /></div>
  );

  return (
    <div>
      <h1 style={{ fontFamily: 'var(--font-serif)', fontSize: '2rem', color: '#FFF', marginBottom: 6 }}>Pricing</h1>
      <p style={{ color: 'var(--color-text-muted)', marginBottom: 24, maxWidth: 760 }}>
        Rates belong to each vehicle. All amounts are in pounds and are before VAT: VAT is added on top and shown separately. A change applies to new estimates and quotations from its start date; quotations already issued never change.
        {!isAdmin && ' You can view rates; only an administrator can change them.'}
      </p>

      <section style={box}>
        <h2 style={{ color: '#FFF', fontFamily: 'var(--font-serif)', fontSize: '1.2rem', margin: '0 0 4px' }}>Vehicle rates</h2>
        <p style={{ color: 'var(--color-text-muted)', fontSize: '0.85rem', margin: '0 0 14px' }}>
          Distance bookings: miles × per-mile rate, plus the empty drive back at the empty-return share of that rate. A return journey (the passenger travels both ways) is every mile at the full rate. Hourly bookings: hours × hourly rate (at least the minimum), with a mileage allowance in each hour; extra time and extra miles are charged after the trip. Waiting is charged after the trip: the free minutes, then each step at the waiting rate.
        </p>
        <div style={{ overflowX: 'auto' }}>
          <table style={{ width: '100%', borderCollapse: 'collapse', minWidth: 760 }}>
            <thead><tr>
              <th style={th}>Vehicle</th><th style={th}>Per mile</th><th style={th}>Empty return</th><th style={th}>Per hour</th><th style={th}>Waiting per hour</th><th style={th}>Minimum hours</th><th style={th}>Included miles / hour</th><th style={th} />
            </tr></thead>
            <tbody>
              {vehicles.map((v) => (
                <React.Fragment key={v.vehicle_id}>
                  <tr>
                    <td style={{ ...td, color: '#FFF', fontWeight: 600 }}>{v.display_name}{!v.active && <span style={{ color: '#888', fontWeight: 400 }}> (inactive)</span>}</td>
                    {v.rate_id && v.per_mile_pence > 0 ? (
                      <>
                        <td style={td}>£{pounds(v.per_mile_pence)}</td><td style={td}>{Number(v.empty_return_percent)}% <span style={{ color: '#9AA4B2' }}>(£{pounds(Math.round((v.per_mile_pence * Number(v.empty_return_percent)) / 100))} a mile)</span></td><td style={td}>£{pounds(v.hourly_rate_pence)}</td><td style={td}>£{pounds(v.waiting_rate_per_hour_pence)}</td>
                        <td style={td}>{Number(v.minimum_hours)}</td><td style={td}>{v.included_miles_per_hour}</td>
                      </>
                    ) : <td style={{ ...td, color: '#F59E0B' }} colSpan={6}>No rates set: no fare is shown for this vehicle.</td>}
                    <td style={{ ...td, textAlign: 'right' }}>{isAdmin && <button type="button" className="btn btn-outline" onClick={() => (editing === v.vehicle_id ? setEditing(null) : startEdit(v))}>{editing === v.vehicle_id ? 'Close' : v.per_mile_pence > 0 ? 'Change' : 'Set rates'}</button>}</td>
                  </tr>
                  {v.upcoming && (
                    <tr><td style={{ ...td, color: '#60A5FA' }} colSpan={8}>Scheduled from {String(v.upcoming.effective_from).slice(0, 10)}: £{pounds(v.upcoming.per_mile_pence)} a mile, £{pounds(v.upcoming.hourly_rate_pence)} an hour, waiting £{pounds(v.upcoming.waiting_rate_per_hour_pence)} an hour.</td></tr>
                  )}
                  {editing === v.vehicle_id && (
                    <tr><td colSpan={8} style={{ ...td, backgroundColor: 'rgba(215,182,93,0.05)' }}>
                      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(min(150px, 100%), 1fr))', gap: 12 }}>
                        {f('perMile', 'Per mile £ (before VAT)')}
                        <div>
                          <label style={lab}>Empty return, % of the per-mile price</label>
                          <input style={inp} type="number" min="0" max="100" step="1" value={form.emptyPct ?? ''} onChange={(e) => setForm({ ...form, emptyPct: e.target.value })} />
                          <div style={{ color: '#9AA4B2', fontSize: '0.75rem', marginTop: 4 }}>= £{(Math.round(toPence(form.perMile) * (Number(form.emptyPct) || 0) / 100) / 100).toFixed(2)} a mile for the empty drive back</div>
                        </div>
                        {f('hourly', 'Per hour £ (before VAT)')}{f('waiting', 'Waiting per hour £ (before VAT)')}
                        <div><label style={lab}>Starts on</label><input style={inp} type="date" min={today()} value={form.from || ''} onChange={(e) => setForm({ ...form, from: e.target.value })} /></div>
                      </div>
                      <details style={{ marginTop: 12 }}>
                        <summary style={{ color: 'var(--color-gold)', cursor: 'pointer', fontSize: '0.88rem' }}>More terms (usually left as they are)</summary>
                        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(min(150px, 100%), 1fr))', gap: 12, marginTop: 10 }}>
                          <p style={{ gridColumn: '1 / -1', margin: 0, color: '#9AA4B2', fontSize: '0.8rem' }}>The minimum hourly booking is set per vehicle in Admin &gt; Fleet.</p>{f('inclMiles', 'Miles included per hour', '1')}{f('freeMin', 'Free waiting, minutes', '1')}{f('stepMin', 'Waiting charged per, minutes', '1')}
                        </div>
                      </details>
                      <div style={{ color: '#CBD5E1', fontSize: '0.88rem', margin: '12px 0', lineHeight: 1.7 }}>
                        Check, before VAT and with {vatRate}% VAT:
                        <ul style={{ margin: '4px 0 0 18px', padding: 0 }}>
                          <li>17-mile one-way trip: <strong>£{(preview().oneWay17 / 100).toFixed(2)}</strong> → £{(preview().inc(preview().oneWay17) / 100).toFixed(2)}</li>
                          <li>55 miles each way (return journey): <strong>£{(preview().both55 / 100).toFixed(2)}</strong> → £{(preview().inc(preview().both55) / 100).toFixed(2)}</li>
                          <li>{Math.max(Number(form.minHours) || 3, 3)}-hour hire: <strong>£{(preview().hire / 100).toFixed(2)}</strong> → £{(preview().inc(preview().hire) / 100).toFixed(2)}</li>
                        </ul>
                      </div>
                      <button type="button" className="btn btn-primary" disabled={busy} onClick={saveRate}>{busy ? 'Saving…' : 'Save rates'}</button>
                    </td></tr>
                  )}
                </React.Fragment>
              ))}
            </tbody>
          </table>
        </div>
      </section>

      <section style={box}>
        <h2 style={{ color: '#FFF', fontFamily: 'var(--font-serif)', fontSize: '1.2rem', margin: '0 0 4px' }}>VAT</h2>
        <p style={{ color: 'var(--color-text-muted)', fontSize: '0.85rem', margin: '0 0 14px' }}>VAT is added to the booking fare and to the charges added after the trip, and is shown as its own line. Untick a kind of charge that carries no VAT (for example parking and tolls passed on at cost); ask your accountant if unsure.</p>
        <div style={{ display: 'flex', gap: 20, flexWrap: 'wrap', alignItems: 'flex-end' }}>
          <div style={{ width: 140 }}><label style={lab}>VAT rate %</label><input style={inp} type="number" min="0" max="100" step="0.5" disabled={!isAdmin} value={vat.ratePercent} onChange={(e) => setVat({ ...vat, ratePercent: e.target.value })} /></div>
          {([['fare', 'Booking fare'], ['extras', 'Optional extras'], ['service', 'Services (Windsor Suite, meet and greet)'], ['extra_time', 'Extra time'], ['extra_miles', 'Extra miles'], ['waiting', 'Waiting'], ['parking', 'Parking'], ['toll', 'Tolls'], ['other', 'Other charges']] as [string, string][]).map(([k, l]) => (
            <label key={k} style={{ color: '#E5E7EB', display: 'flex', gap: 8, alignItems: 'center', paddingBottom: 8 }}>
              <input type="checkbox" disabled={!isAdmin} checked={vat.taxable[k] !== false} onChange={(e) => setVat({ ...vat, taxable: { ...vat.taxable, [k]: e.target.checked } })} /> {l}
            </label>
          ))}
          {isAdmin && <button type="button" className="btn btn-primary" disabled={busy} onClick={saveVat}>{busy ? 'Saving…' : 'Save VAT'}</button>}
        </div>
      </section>

      <ServiceRatesPanel isAdmin={isAdmin} />

      <section style={box}>
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 12, flexWrap: 'wrap' }}>
          <div>
            <h2 style={{ color: '#FFF', fontFamily: 'var(--font-serif)', fontSize: '1.2rem', margin: '0 0 4px' }}>Charges</h2>
            <p style={{ color: 'var(--color-text-muted)', fontSize: '0.85rem', margin: 0 }}>Other optional extras the customer can choose when booking, such as child seats (amounts before VAT). Airport services have their own prices above. Waiting, parking, tolls, extra time and extra miles are worked out after the trip from the vehicle rates, so they are not set here.</p>
          </div>
          {isAdmin && <button type="button" className="btn btn-primary" onClick={() => setCharge(blankCharge())}>Add charge</button>}
        </div>
        <div style={{ overflowX: 'auto', marginTop: 14 }}>
          <table style={{ width: '100%', borderCollapse: 'collapse', minWidth: 700 }}>
            <thead><tr><th style={th}>Charge</th><th style={th}>Amount</th><th style={th}>Applies to</th><th style={th}>Type</th><th style={th}>Status</th><th style={th} /></tr></thead>
            <tbody>
              {charges.map((c) => (
                <tr key={c.id}>
                  <td style={td}><span style={{ color: '#FFF', fontWeight: 600 }}>{c.name}</span><div style={{ color: '#888', fontSize: '0.75rem' }}>{c.code}</div></td>
                  <td style={td}>{c.charge_type === 'percent' ? `${Number(c.percent)}% of fare` : `£${pounds(c.amount_pence)}${c.charge_type === 'per_unit' ? ' each' : c.charge_type === 'per_passenger' ? ' per passenger' : ''}`}<div style={{ color: '#888', fontSize: '0.75rem' }}>{c.charged_when === 'after_trip' ? 'Charged after the journey' : 'Added to the fare'}{(c.airport_codes || []).length ? ` · ${(c.airport_codes || []).join(', ')} only` : ''}</div></td>
                  <td style={td}>{(c.service_types?.length ? c.service_types.map((s: string) => SERVICES.find((x) => x[0] === s)?.[1] || s).join(', ') : 'All bookings')}{c.window_start ? ` · ${String(c.window_start).slice(0, 5)}–${String(c.window_end).slice(0, 5)}` : ''}</td>
                  <td style={td}>{c.mandatory ? 'Required' : 'Optional'}</td>
                  <td style={{ ...td, color: c.active ? '#4ADE80' : '#888' }}>{c.active ? 'On' : 'Off'}</td>
                  <td style={{ ...td, textAlign: 'right', whiteSpace: 'nowrap' }}>{isAdmin && <><button type="button" className="btn btn-outline" onClick={() => editCharge(c)}>Edit</button>{' '}<button type="button" className="btn btn-outline" onClick={() => removeCharge(c)}>Delete</button></>}</td>
                </tr>
              ))}
              {charges.length === 0 && <tr><td style={td} colSpan={6}>No charges yet.</td></tr>}
            </tbody>
          </table>
        </div>

        {charge && (() => {
          const set = (patch: Rate) => setCharge({ ...charge, ...patch });
          const pill = (on: boolean): React.CSSProperties => ({ padding: '7px 14px', borderRadius: 999, cursor: 'pointer', fontSize: '0.86rem', border: `1px solid ${on ? 'var(--color-gold)' : 'var(--color-border)'}`, background: on ? 'rgba(215,182,93,0.16)' : 'transparent', color: on ? '#FFF' : '#B8C0CC' });
          const seg = (on: boolean): React.CSSProperties => ({ flex: 1, padding: '10px 12px', cursor: 'pointer', textAlign: 'center', fontSize: '0.88rem', border: 0, background: on ? 'var(--color-gold)' : 'transparent', color: on ? '#14181D' : '#CBD5E1', fontWeight: on ? 700 : 400 });
          const segWrap: React.CSSProperties = { display: 'flex', border: '1px solid var(--color-border)', overflow: 'hidden' };
          const section: React.CSSProperties = { padding: '18px 24px', borderTop: '1px solid var(--color-border)' };
          const head: React.CSSProperties = { color: '#FFF', fontSize: '0.95rem', fontWeight: 700, margin: '0 0 2px' };
          const sub: React.CSSProperties = { color: 'var(--color-text-muted)', fontSize: '0.82rem', margin: '0 0 12px' };
          const timed = !!(charge.window_start || charge.window_end) || charge.timed;
          const names = SERVICES.filter(([v]) => charge.service_types.includes(v)).map((x) => x[1]);
          const amountText = charge.charge_type === 'percent' ? `${Number(charge.percent) || 0}% of the fare` : `£${(toPence(String(charge.amount || '0')) / 100).toFixed(2)}${charge.charge_type === 'per_unit' ? ' each' : charge.charge_type === 'per_passenger' ? ' per passenger' : ''}${charge.charged_when === 'after_trip' ? ', charged after the journey' : ''}`;
          const summary = `${charge.name || 'This charge'}: ${amountText}, ${charge.mandatory ? 'added automatically to' : 'offered on'} ${names.length ? names.join(', ').toLowerCase() : 'every booking'}${timed && charge.window_start ? `, for pickups between ${charge.window_start} and ${charge.window_end}` : ''}${charge.active ? '' : ' (currently switched off)'}.`;
          return (
            <div role="dialog" aria-modal="true" aria-label={charge.isNew ? 'New charge' : 'Edit charge'}
              onKeyDown={(e) => { if (e.key === 'Escape') setCharge(null); }}
              onMouseDown={(e) => { if (e.target === e.currentTarget) setCharge(null); }}
              style={{ position: 'fixed', inset: 0, zIndex: 1000, background: 'rgba(0,0,0,0.65)', display: 'flex', alignItems: 'flex-start', justifyContent: 'center', padding: '16px', overflowY: 'auto' }}>
              <div style={{ width: '100%', maxWidth: 680, maxHeight: 'calc(100dvh - 96px)', margin: 'auto', display: 'flex', flexDirection: 'column', background: 'var(--color-surface, #141A1F)', border: '1px solid var(--color-gold)', boxShadow: '0 24px 60px rgba(0,0,0,0.6)' }}>
                <div style={{ flex: 1, minHeight: 0, overflowY: 'auto' }}>
                <div style={{ padding: '20px 24px', display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                  <div>
                    <h3 style={{ color: '#FFF', fontFamily: 'var(--font-serif)', fontSize: '1.35rem', margin: 0 }}>{charge.isNew ? 'New charge' : 'Edit charge'}</h3>
                    <p style={{ color: 'var(--color-text-muted)', fontSize: '0.84rem', margin: '2px 0 0' }}>Amounts are in pounds and before VAT.</p>
                  </div>
                  <button type="button" aria-label="Close" onClick={() => setCharge(null)} style={{ background: 'none', border: 0, color: '#CBD5E1', fontSize: '1.6rem', cursor: 'pointer', lineHeight: 1 }}>×</button>
                </div>

                <div style={section}>
                  <p style={head}>What is it called?</p>
                  <p style={sub}>This is the name customers see on their estimate and quotation.</p>
                  <input style={inp} autoFocus placeholder="e.g. Extra stop" value={charge.name}
                    onChange={(e) => set({ name: e.target.value, ...(charge.isNew && !charge.codeTouched ? { code: makeCode(e.target.value, charges.map((c) => c.code)) } : {}) })} />
                  <p style={{ color: '#7C8798', fontSize: '0.78rem', margin: '8px 0 0' }}>
                    Code: <strong style={{ color: '#B8C0CC' }}>{charge.code || 'made from the name'}</strong>
                    {charge.isNew && (<> · <button type="button" onClick={() => { const c = window.prompt('Code (lower-case letters, numbers, underscores)', charge.code); if (c !== null) set({ codeTouched: true, code: c.toLowerCase().replace(/[^a-z0-9_]/g, '_') }); }} style={{ background: 'none', border: 0, color: 'var(--color-gold)', cursor: 'pointer', textDecoration: 'underline', padding: 0, fontSize: '0.78rem' }}>change</button></>)}
                    {!charge.isNew && ' (cannot change after saving)'}
                  </p>
                </div>

                <div style={section}>
                  <p style={head}>How much is it?</p>
                  <div style={{ ...segWrap, marginBottom: 12 }} role="radiogroup" aria-label="How it is charged">
                    {[['fixed', 'Fixed amount'], ['per_unit', 'Each (seat, stop…)'], ['per_passenger', 'Per passenger'], ['percent', '% of the fare']].map(([v, l]) => (
                      <button key={v} type="button" role="radio" aria-checked={charge.charge_type === v} style={seg(charge.charge_type === v)} onClick={() => set({ charge_type: v })}>{l}</button>
                    ))}
                  </div>
                  <div style={{ position: 'relative', maxWidth: 220 }}>
                    <span style={{ position: 'absolute', left: 12, top: '50%', transform: 'translateY(-50%)', color: '#9AA4B2' }}>{charge.charge_type === 'percent' ? '%' : '£'}</span>
                    {charge.charge_type === 'percent'
                      ? <input aria-label="Percent" style={{ ...inp, paddingLeft: 30 }} type="number" min="0" step="0.5" value={charge.percent} onChange={(e) => set({ percent: e.target.value })} />
                      : <input aria-label="Amount in pounds" style={{ ...inp, paddingLeft: 30 }} type="number" min="0" step="0.01" placeholder="0.00" value={charge.amount} onChange={(e) => set({ amount: e.target.value })} />}
                  </div>
                </div>

                <div style={section}>
                  <p style={head}>When does it apply?</p>
                  <p style={sub}>Pick the booking types. Leave all unticked to apply it to every booking.</p>
                  <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', marginBottom: 14 }}>
                    {SERVICES.map(([val, name]) => {
                      const on = charge.service_types.includes(val);
                      return <button key={val} type="button" aria-pressed={on} style={pill(on)} onClick={() => set({ service_types: on ? charge.service_types.filter((s: string) => s !== val) : [...charge.service_types, val] })}>{on ? '✓ ' : ''}{name}</button>;
                    })}
                  </div>
                  <label style={{ color: '#E5E7EB', display: 'flex', gap: 8, alignItems: 'center', cursor: 'pointer' }}>
                    <input type="checkbox" checked={timed} onChange={(e) => set(e.target.checked ? { timed: true } : { timed: false, window_start: '', window_end: '' })} /> Only for pickups at certain times of day (London time)
                  </label>
                  {timed && (
                    <div style={{ display: 'flex', gap: 10, alignItems: 'center', marginTop: 10, flexWrap: 'wrap' }}>
                      <input aria-label="From time" style={{ ...inp, maxWidth: 140 }} type="time" value={charge.window_start || ''} onChange={(e) => set({ window_start: e.target.value })} />
                      <span style={{ color: '#9AA4B2' }}>to</span>
                      <input aria-label="To time" style={{ ...inp, maxWidth: 140 }} type="time" value={charge.window_end || ''} onChange={(e) => set({ window_end: e.target.value })} />
                      <span style={{ color: '#7C8798', fontSize: '0.8rem' }}>e.g. 22:00 to 06:00 for nights</span>
                    </div>
                  )}
                </div>

                <div style={section}>
                  <p style={head}>Is it automatic?</p>
                  <div style={{ ...segWrap, marginBottom: 8 }} role="radiogroup" aria-label="Required or optional">
                    <button type="button" role="radio" aria-checked={!!charge.mandatory} style={seg(!!charge.mandatory)} onClick={() => set({ mandatory: true })}>Required: added automatically</button>
                    <button type="button" role="radio" aria-checked={!charge.mandatory} style={seg(!charge.mandatory)} onClick={() => set({ mandatory: false })}>Optional: customer chooses</button>
                  </div>
                  {!charge.mandatory && (
                    <div style={{ marginTop: 14 }}>
                      <p style={head}>When is it charged?</p>
                      <div style={{ ...segWrap, marginBottom: 8 }} role="radiogroup" aria-label="When it is charged">
                        <button type="button" role="radio" aria-checked={charge.charged_when !== 'after_trip'} style={seg(charge.charged_when !== 'after_trip')} onClick={() => set({ charged_when: 'booking' })}>Added to the fare when booking</button>
                        <button type="button" role="radio" aria-checked={charge.charged_when === 'after_trip'} style={seg(charge.charged_when === 'after_trip')} onClick={() => set({ charged_when: 'after_trip' })}>Charged after the journey</button>
                      </div>
                      <p style={{ color: '#7C8798', fontSize: '0.8rem', margin: '0 0 10px' }}>The booking form lists this service for the booking types above. If it is charged after the journey, the customer is told so when booking and the office approves the charge once the trip is done. VAT is shown separately either way.</p>
                      <label style={lab}>Only at these airports (codes, for example LHR; leave empty for all)</label>
                      <input style={{ ...inp, maxWidth: 320 }} placeholder="e.g. LHR" value={charge.airports || ''} onChange={(e) => set({ airports: e.target.value.toUpperCase() })} />
                    </div>
                  )}
                  <div style={{ display: 'flex', gap: 20, flexWrap: 'wrap', alignItems: 'flex-end', marginTop: 16 }}>
                    <div><label style={lab}>Starts on</label><input style={inp} type="date" value={charge.effective_from || ''} onChange={(e) => set({ effective_from: e.target.value })} /></div>
                    <div><label style={lab}>Ends on (optional)</label><input style={inp} type="date" value={charge.effective_to || ''} onChange={(e) => set({ effective_to: e.target.value })} /></div>
                    <label style={{ color: '#E5E7EB', display: 'flex', gap: 8, alignItems: 'center', cursor: 'pointer', paddingBottom: 8 }}>
                      <input type="checkbox" checked={!!charge.active} onChange={(e) => set({ active: e.target.checked })} /> Switched on
                    </label>
                  </div>
                </div>

                <div style={{ ...section, background: 'rgba(215,182,93,0.07)' }}>
                  <p style={{ color: '#E5E7EB', fontSize: '0.9rem', margin: 0 }}><strong style={{ color: 'var(--color-gold)' }}>Summary.</strong> {summary}</p>
                </div>
                </div>
                <div style={{ flexShrink: 0, padding: '14px 24px', borderTop: '1px solid var(--color-border)', background: 'var(--color-surface, #141A1F)', display: 'flex', justifyContent: 'flex-end', gap: 10 }}>
                  <button type="button" className="btn btn-outline" onClick={() => setCharge(null)}>Cancel</button>
                  <button type="button" className="btn btn-primary" disabled={busy || !charge.name.trim()} onClick={saveCharge}>{busy ? 'Saving…' : charge.isNew ? 'Add charge' : 'Save changes'}</button>
                </div>
              </div>
            </div>
          );
        })()}
      </section>
    </div>
  );
}
