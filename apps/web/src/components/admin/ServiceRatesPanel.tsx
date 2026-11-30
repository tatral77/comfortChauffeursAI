'use client';

import React, { useCallback, useEffect, useState } from 'react';
import { staffCall } from '@/lib/staffApi';
import { useDialogs } from '@/components/DialogProvider';

const box: React.CSSProperties = { backgroundColor: 'var(--color-surface)', border: '1px solid var(--color-border)', padding: 20, marginBottom: 24 };
const inp: React.CSSProperties = { width: '100%', padding: '8px 10px', backgroundColor: 'rgba(255,255,255,0.03)', border: '1px solid var(--color-border)', color: '#FFF', fontSize: '0.92rem', boxSizing: 'border-box' };
const lab: React.CSSProperties = { display: 'block', fontSize: '0.72rem', color: 'var(--color-text-muted)', textTransform: 'uppercase', marginBottom: 4 };
const th: React.CSSProperties = { padding: '8px 10px', color: 'var(--color-gold)', textAlign: 'left', fontSize: '0.78rem' };
const td: React.CSSProperties = { padding: '8px 10px', color: '#E5E7EB', fontSize: '0.86rem', borderTop: '1px solid rgba(255,255,255,0.06)', verticalAlign: 'top' };

const MODELS: [string, string, string][] = [
  ['fixed', 'One price per booking', 'For example a buggy.'],
  ['per_unit', 'A price for each one chosen', 'For example each porter; the customer chooses how many.'],
  ['per_passenger', 'A price for each passenger', ''],
  ['base_plus_extra', 'Base price, then extra per passenger', 'For example £150 for up to 3 passengers, then £35 for each extra passenger.'],
  ['bands', 'One group price by group size', 'For example 1-3 passengers one price, 4-6 another.'],
  ['none', 'Not offered from this date', 'Stops offering the service at this airport.']
];
const pounds = (p: any) => (p === undefined || p === null || p === '' ? '' : (Number(p) / 100).toFixed(2));
const toPence = (v: string) => Math.round((parseFloat(v) || 0) * 100);
const today = () => new Date().toISOString().slice(0, 10);

type Row = Record<string, any>;

/** Admin: the services offered at airports (Windsor Suite, meet and greet, buggy, porter) and the price list for each airport. */
export default function ServiceRatesPanel({ isAdmin }: { isAdmin: boolean }) {
  const dlg = useDialogs();
  const [services, setServices] = useState<Row[]>([]);
  const [airports, setAirports] = useState<Row[]>([]);
  const [edit, setEdit] = useState<Row | null>(null);
  const [busy, setBusy] = useState(false);
  const [showHistory, setShowHistory] = useState<string | null>(null);

  const load = useCallback(async () => {
    try {
      setServices(await staffCall('GET', 'admin/pricing/services'));
      if (!airports.length) setAirports(await staffCall('GET', 'api/v1/airports'));
    } catch (e: any) {
      dlg.notify(e.message || 'Could not load services.', 'error');
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  useEffect(() => { load(); }, [load]);

  /** Opens the rate editor, starting from the airport's current rate when it has one. */
  const openEditor = (svc: Row, airportCode?: string) => {
    const cur = airportCode ? svc.rates.find((r: Row) => r.airportCode === airportCode && !r.upcoming) : null;
    const p = cur?.params || {};
    setEdit({
      svc, airport: airportCode || '', from: today(), model: cur?.model && cur.model !== 'none' ? cur.model : 'fixed', vatIncluded: cur ? !!cur.vatIncluded : false,
      pence: pounds(p.pence), basePence: pounds(p.basePence), included: String(p.includedPassengers ?? 3), extraPence: pounds(p.extraPence),
      bands: (p.bands || [{ from: 1, to: 3, pence: '' }]).map((b: Row) => ({ from: String(b.from), to: String(b.to), pence: pounds(b.pence) }))
    });
  };

  const saveRate = async () => {
    if (!edit) return;
    const params: Row = {};
    if (['fixed', 'per_unit', 'per_passenger'].includes(edit.model)) params.pence = toPence(edit.pence);
    if (edit.model === 'base_plus_extra') { params.basePence = toPence(edit.basePence); params.includedPassengers = Number(edit.included); params.extraPence = toPence(edit.extraPence); }
    if (edit.model === 'bands') params.bands = edit.bands.map((b: Row) => ({ from: Number(b.from), to: Number(b.to), pence: toPence(b.pence) }));
    setBusy(true);
    try {
      await staffCall('POST', `admin/pricing/services/${edit.svc.id}/rates`, { airport_code: edit.airport, effective_from: edit.from, model: edit.model, vat_included: !!edit.vatIncluded, params });
      dlg.notify(edit.from > today() ? `Rate saved. It starts on ${edit.from}.` : 'Rate saved and in use now.', 'success');
      setEdit(null);
      await load();
    } catch (e: any) {
      dlg.notify(e.message || 'Could not save.', 'error');
    } finally { setBusy(false); }
  };

  const run = async (fn: () => Promise<unknown>, ok: string) => {
    try { await fn(); dlg.notify(ok, 'success'); await load(); } catch (e: any) { dlg.notify(e.message || 'Could not save.', 'error'); }
  };

  const newService = async () => {
    const name = await dlg.prompt({ title: 'New service', message: 'The name customers see, for example "Fast track".', inputLabel: 'Name', multiline: false, required: true, confirmLabel: 'Create' });
    if (name) run(() => staffCall('POST', 'admin/pricing/services', { name }), 'Service created. Now add a rate for an airport.');
  };

  const current = (svc: Row) => {
    const byAirport = new Map<string, Row>();
    for (const r of svc.rates) if (!r.upcoming && !byAirport.has(r.airportCode)) byAirport.set(r.airportCode, r);
    return Array.from(byAirport.values());
  };

  const set = (patch: Row) => setEdit((e) => (e ? { ...e, ...patch } : e));

  return (
    <section style={box}>
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 12, flexWrap: 'wrap' }}>
        <div>
          <h2 style={{ color: '#FFF', fontFamily: 'var(--font-serif)', fontSize: '1.2rem', margin: '0 0 4px' }}>Airport services</h2>
          <p style={{ color: 'var(--color-text-muted)', fontSize: '0.85rem', margin: 0, maxWidth: 760 }}>
            Windsor Suite, meet and greet, buggy and porter. Each airport has its own prices, and a service is offered at an airport only when it has a price there. These are charged after the journey, and VAT is shown separately. A new price starts on the date you choose; earlier prices are kept.
          </p>
        </div>
        {isAdmin && <button type="button" className="btn btn-primary" onClick={newService}>New service</button>}
      </div>

      {services.map((svc) => (
        <div key={svc.id} style={{ border: '1px solid rgba(255,255,255,0.08)', padding: 14, marginTop: 14 }}>
          <div style={{ display: 'flex', justifyContent: 'space-between', gap: 10, flexWrap: 'wrap', alignItems: 'center' }}>
            <div>
              <strong style={{ color: '#FFF', fontSize: '1rem' }}>{svc.name}</strong>
              <span style={{ color: svc.active ? '#4ADE80' : '#888', marginLeft: 10, fontSize: '0.8rem' }}>{svc.active ? 'Offered' : 'Switched off'}</span>
              <div style={{ color: '#9AA4B2', fontSize: '0.8rem' }}>
                {svc.serviceTypes.map((t: string) => (t === 'airport-pickup' ? 'Arrival' : t === 'airport-dropoff' ? 'Departure' : t)).join(' and ') || 'All bookings'}
                {svc.unitLabel ? ` · customer chooses how many ${svc.unitLabel}s (up to ${svc.maxQuantity})` : ''}
              </div>
            </div>
            {isAdmin && (
              <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
                <button type="button" className="btn btn-outline" onClick={() => openEditor(svc)}>Add airport price</button>
                <button type="button" className="btn btn-outline" onClick={() => run(() => staffCall('PUT', `admin/pricing/services/${svc.id}`, { active: !svc.active }), svc.active ? 'Service switched off.' : 'Service switched on.')}>{svc.active ? 'Switch off' : 'Switch on'}</button>
              </div>
            )}
          </div>

          <div style={{ overflowX: 'auto', marginTop: 8 }}>
            <table style={{ width: '100%', borderCollapse: 'collapse', minWidth: 560 }}>
              <thead><tr><th style={th}>Airport</th><th style={th}>Price</th><th style={th}>From</th><th style={th} /></tr></thead>
              <tbody>
                {current(svc).map((r) => (
                  <tr key={r.id}>
                    <td style={{ ...td, color: '#FFF', fontWeight: 700 }}>{r.airportCode}</td>
                    <td style={td}>{r.summary}</td>
                    <td style={td}>{r.effectiveFrom}</td>
                    <td style={{ ...td, textAlign: 'right', whiteSpace: 'nowrap' }}>
                      {isAdmin && <button type="button" className="btn btn-outline" onClick={() => openEditor(svc, r.airportCode)}>Change</button>}
                    </td>
                  </tr>
                ))}
                {svc.rates.filter((r: Row) => r.upcoming).map((r: Row) => (
                  <tr key={r.id}>
                    <td style={{ ...td, color: '#60A5FA', fontWeight: 700 }}>{r.airportCode}</td>
                    <td style={{ ...td, color: '#60A5FA' }}>{r.summary}</td>
                    <td style={{ ...td, color: '#60A5FA' }}>Scheduled from {r.effectiveFrom}</td>
                    <td style={{ ...td, textAlign: 'right' }}>{isAdmin && <button type="button" className="btn btn-outline" onClick={async () => { if (await dlg.confirm({ title: 'Remove this scheduled price?', confirmLabel: 'Remove', danger: true })) run(() => staffCall('DELETE', `admin/pricing/service-rates/${r.id}`), 'Scheduled price removed.'); }}>Remove</button>}</td>
                  </tr>
                ))}
                {svc.rates.length === 0 && <tr><td style={td} colSpan={4}>No airport has a price yet, so this service is not offered anywhere.</td></tr>}
              </tbody>
            </table>
          </div>
          {svc.rates.length > 0 && (
            <button type="button" onClick={() => setShowHistory(showHistory === svc.id ? null : svc.id)} style={{ background: 'none', border: 0, color: 'var(--color-gold)', cursor: 'pointer', fontSize: '0.8rem', textDecoration: 'underline', padding: 0, marginTop: 6 }}>
              {showHistory === svc.id ? 'Hide price history' : 'Show price history'}
            </button>
          )}
          {showHistory === svc.id && (
            <table style={{ width: '100%', borderCollapse: 'collapse', marginTop: 6 }}>
              <tbody>
                {svc.rates.map((r: Row) => (
                  <tr key={r.id}><td style={td}>{r.airportCode}</td><td style={td}>{r.effectiveFrom}</td><td style={td}>{r.summary}</td><td style={{ ...td, color: '#888' }}>{r.changedBy || ''}</td></tr>
                ))}
              </tbody>
            </table>
          )}
        </div>
      ))}

      {edit && (
        <div role="dialog" aria-modal="true" aria-label="Airport price" onKeyDown={(e) => { if (e.key === 'Escape') setEdit(null); }}
          onMouseDown={(e) => { if (e.target === e.currentTarget) setEdit(null); }}
          style={{ position: 'fixed', inset: 0, zIndex: 1000, background: 'rgba(0,0,0,0.65)', display: 'flex', alignItems: 'flex-start', justifyContent: 'center', padding: 16, overflowY: 'auto' }}>
          <div style={{ width: '100%', maxWidth: 640, maxHeight: 'calc(100dvh - 96px)', margin: 'auto', display: 'flex', flexDirection: 'column', background: 'var(--color-surface, #141A1F)', border: '1px solid var(--color-gold)', boxShadow: '0 24px 60px rgba(0,0,0,0.6)' }}>
            <div style={{ flex: 1, minHeight: 0, overflowY: 'auto', padding: 24 }}>
              <h3 style={{ color: '#FFF', fontFamily: 'var(--font-serif)', fontSize: '1.3rem', margin: '0 0 14px' }}>{edit.svc.name}: price at an airport</h3>
              <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(200px, 1fr))', gap: 12 }}>
                <div>
                  <label style={lab}>Airport</label>
                  <select style={inp} value={edit.airport} onChange={(e) => set({ airport: e.target.value })}>
                    <option value="">Choose an airport</option>
                    {airports.map((a) => <option key={a.code} value={a.code}>{a.code} · {a.name}</option>)}
                  </select>
                </div>
                <div><label style={lab}>Starts on</label><input style={inp} type="date" value={edit.from} onChange={(e) => set({ from: e.target.value })} /></div>
              </div>

              <p style={{ color: '#FFF', fontWeight: 700, margin: '18px 0 8px' }}>How is it priced?</p>
              <div style={{ display: 'grid', gap: 6 }}>
                {MODELS.map(([v, l, h]) => (
                  <label key={v} style={{ display: 'flex', gap: 10, alignItems: 'flex-start', cursor: 'pointer', color: '#E5E7EB' }}>
                    <input type="radio" name="model" checked={edit.model === v} onChange={() => set({ model: v })} style={{ marginTop: 4 }} />
                    <span>{l}{h && <span style={{ display: 'block', color: '#7C8798', fontSize: '0.78rem' }}>{h}</span>}</span>
                  </label>
                ))}
              </div>

              {edit.model !== 'none' && (
                <div style={{ marginTop: 16 }}>
                  {['fixed', 'per_unit', 'per_passenger'].includes(edit.model) && (
                    <div style={{ maxWidth: 220 }}><label style={lab}>Price £{edit.model === 'per_unit' ? ` each ${edit.svc.unitLabel || ''}` : edit.model === 'per_passenger' ? ' per passenger' : ''}</label><input style={inp} type="number" min="0" step="0.01" value={edit.pence} onChange={(e) => set({ pence: e.target.value })} /></div>
                  )}
                  {edit.model === 'base_plus_extra' && (
                    <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(160px, 1fr))', gap: 12 }}>
                      <div><label style={lab}>Base price £</label><input style={inp} type="number" min="0" step="0.01" value={edit.basePence} onChange={(e) => set({ basePence: e.target.value })} /></div>
                      <div><label style={lab}>Passengers included</label><input style={inp} type="number" min="1" step="1" value={edit.included} onChange={(e) => set({ included: e.target.value })} /></div>
                      <div><label style={lab}>Each extra passenger £</label><input style={inp} type="number" min="0" step="0.01" value={edit.extraPence} onChange={(e) => set({ extraPence: e.target.value })} /></div>
                    </div>
                  )}
                  {edit.model === 'bands' && (
                    <div>
                      <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr 1.6fr auto', gap: 8, alignItems: 'end' }}>
                        <span style={lab}>From passengers</span><span style={lab}>To passengers</span><span style={lab}>Group price £</span><span />
                        {edit.bands.map((b: Row, i: number) => (
                          <React.Fragment key={i}>
                            <input style={inp} type="number" min="1" value={b.from} onChange={(e) => set({ bands: edit.bands.map((x: Row, j: number) => (j === i ? { ...x, from: e.target.value } : x)) })} />
                            <input style={inp} type="number" min="1" value={b.to} onChange={(e) => set({ bands: edit.bands.map((x: Row, j: number) => (j === i ? { ...x, to: e.target.value } : x)) })} />
                            <input style={inp} type="number" min="0" step="0.01" value={b.pence} onChange={(e) => set({ bands: edit.bands.map((x: Row, j: number) => (j === i ? { ...x, pence: e.target.value } : x)) })} />
                            <button type="button" aria-label="Remove this band" className="btn btn-outline" onClick={() => set({ bands: edit.bands.filter((_: Row, j: number) => j !== i) })}>×</button>
                          </React.Fragment>
                        ))}
                      </div>
                      <button type="button" className="btn btn-outline" style={{ marginTop: 10 }} onClick={() => { const last = edit.bands[edit.bands.length - 1]; const from = last ? Number(last.to) + 1 : 1; set({ bands: [...edit.bands, { from: String(from), to: String(from + 2), pence: '' }] }); }}>Add a band</button>
                    </div>
                  )}
                  <label style={{ display: 'flex', gap: 8, alignItems: 'center', color: '#E5E7EB', marginTop: 16, cursor: 'pointer' }}>
                    <input type="checkbox" checked={!!edit.vatIncluded} onChange={(e) => set({ vatIncluded: e.target.checked })} />
                    These prices already include VAT (the customer sees VAT split out; the total is exactly what you enter)
                  </label>
                  {!edit.vatIncluded && <p style={{ color: '#7C8798', fontSize: '0.8rem', margin: '6px 0 0' }}>Without the tick, VAT is added on top of these prices and shown separately.</p>}
                </div>
              )}
            </div>
            <div style={{ flexShrink: 0, padding: '14px 24px', borderTop: '1px solid var(--color-border)', display: 'flex', justifyContent: 'flex-end', gap: 10 }}>
              <button type="button" className="btn btn-outline" onClick={() => setEdit(null)}>Cancel</button>
              <button type="button" className="btn btn-primary" disabled={busy || !edit.airport} onClick={saveRate}>{busy ? 'Saving…' : 'Save price'}</button>
            </div>
          </div>
        </div>
      )}
    </section>
  );
}
