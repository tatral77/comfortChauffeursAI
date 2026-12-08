'use client';

import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { useDialogs } from '@/components/DialogProvider';
import { staffCall } from '@/lib/staffApi';
import { getStoredUser } from '@/lib/auth';
import MapLocationBox from '@/components/MapLocationBox';

const REGIONS = ['England', 'Scotland', 'Wales', 'Northern Ireland'];
const KIND_LABEL: Record<string, string> = { arrival_pickup: 'Arrivals (pickup)', departure_dropoff: 'Departures (drop-off)' };

const box: React.CSSProperties = { backgroundColor: 'var(--color-surface)', border: '1px solid var(--color-border)', padding: 20, marginBottom: 24 };
const inp: React.CSSProperties = { width: '100%', padding: '8px 10px', backgroundColor: 'rgba(255,255,255,0.03)', border: '1px solid var(--color-border)', color: '#FFF', fontSize: '0.92rem', boxSizing: 'border-box' };
const lab: React.CSSProperties = { display: 'block', fontSize: '0.72rem', color: 'var(--color-text-muted)', textTransform: 'uppercase', marginBottom: 4 };
const th: React.CSSProperties = { padding: '10px 12px', color: 'var(--color-gold)', textAlign: 'left', fontSize: '0.8rem' };
const td: React.CSSProperties = { padding: '10px 12px', color: '#E5E7EB', fontSize: '0.88rem', borderTop: '1px solid rgba(255,255,255,0.06)', verticalAlign: 'top' };

type Row = Record<string, any>;

export default function AdminAirportsPage() {
  const dlg = useDialogs();
  const [isAdmin, setIsAdmin] = useState(false);
  // Read after the page loads in the browser: the signed-in user is not known while the page is first built.
  useEffect(() => { setIsAdmin(!!getStoredUser()?.roles?.includes('admin')); }, []);
  const [airports, setAirports] = useState<Row[]>([]);
  const [q, setQ] = useState('');
  const [region, setRegion] = useState('');
  const [open, setOpen] = useState<string | null>(null);
  const [edit, setEdit] = useState<Row | null>(null);
  const [fresh, setFresh] = useState<Row | null>(null);
  const [busy, setBusy] = useState(false);

  const load = useCallback(async () => {
    try { setAirports(await staffCall('GET', 'admin/airports')); } catch (e: any) { dlg.notify(e.message || 'Could not load airports.', 'error'); }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  useEffect(() => { load(); }, [load]);

  const shown = useMemo(() => airports.filter((a) => (!region || a.region === region) && (!q.trim() || `${a.code} ${a.name} ${a.city || ''}`.toLowerCase().includes(q.trim().toLowerCase()))), [airports, q, region]);

  const run = async (fn: () => Promise<unknown>, ok: string) => {
    setBusy(true);
    try { await fn(); dlg.notify(ok, 'success'); await load(); return true; } catch (e: any) { dlg.notify(e.message || 'Could not save.', 'error'); return false; } finally { setBusy(false); }
  };

  const saveAirport = async () => {
    if (!edit) return;
    const body = { name: edit.name, city: edit.city || '', region: edit.region, postcode: edit.postcode || '', address: edit.address, place_id: edit.placeId || '', latitude: edit.latitude ?? null, longitude: edit.longitude ?? null, active: !!edit.active, sort_order: Number(edit.sortOrder) || 100 };
    if (await run(() => staffCall('PUT', `admin/airports/${edit.id}`, body), 'Airport saved.')) setEdit(null);
  };

  const addAirport = async () => {
    if (!fresh) return;
    if (await run(() => staffCall('POST', 'admin/airports', { code: fresh.code, name: fresh.name, city: fresh.city, region: fresh.region, postcode: fresh.postcode, address: fresh.address, place_id: fresh.placeId || '', latitude: fresh.latitude ?? null, longitude: fresh.longitude ?? null }), 'Airport added. Now add its terminals.')) setFresh(null);
  };

  const askTerminal = async (a: Row) => {
    const name = await dlg.prompt({ title: `New terminal at ${a.code}`, inputLabel: 'Terminal name', multiline: false, required: true, confirmLabel: 'Add terminal' });
    if (name) run(() => staffCall('POST', `admin/airports/${a.id}/terminals`, { name }), 'Terminal added.');
  };

  const editPoint = async (p: Row) => {
    const address = await dlg.prompt({ title: p.name, message: 'The address Google uses to find this place. Change it if the pin is not exact.', inputLabel: 'Address', multiline: false, required: true, defaultValue: p.address, confirmLabel: 'Save' });
    if (address) run(() => staffCall('PUT', `admin/airport-points/${p.id}`, { address }), 'Point saved.');
  };

  const addPoint = async (t: Row) => {
    const kind = await dlg.prompt({ title: `New point at ${t.name}`, message: 'Is this where passengers are met, or where they are dropped off?', choices: [{ value: 'arrival_pickup', label: 'Arrivals (pickup)' }, { value: 'departure_dropoff', label: 'Departures (drop-off)' }], confirmLabel: 'Next' });
    if (!kind) return;
    const name = await dlg.prompt({ title: 'Name of the point', message: 'For example "Short stay car park" or "VIP entrance".', inputLabel: 'Name', multiline: false, required: true, confirmLabel: 'Next' });
    if (!name) return;
    const address = await dlg.prompt({ title: 'Address', inputLabel: 'Address', multiline: false, required: true, confirmLabel: 'Add point' });
    if (address) run(() => staffCall('POST', `admin/airport-terminals/${t.id}/points`, { kind, name, address }), 'Point added.');
  };

  return (
    <div>
      <h1 style={{ fontFamily: 'var(--font-serif)', fontSize: '2rem', color: '#FFF', marginBottom: 6 }}>Airports</h1>
      <p style={{ color: 'var(--color-text-muted)', marginBottom: 20, maxWidth: 780 }}>
        Every UK airport with its terminals and the places where passengers are met (arrivals) or dropped (departures). Airport pickup and drop-off bookings use these places, so the distance, the fare and the chauffeur&apos;s directions are exact.
        {!isAdmin && ' You can view the list; only an administrator can change it.'}
      </p>

      <div style={{ display: 'flex', gap: 12, flexWrap: 'wrap', marginBottom: 16, alignItems: 'flex-end' }}>
        <div style={{ flex: '1 1 260px' }}><label style={lab}>Search</label><input style={inp} placeholder="Name, code or city" value={q} onChange={(e) => setQ(e.target.value)} /></div>
        <div style={{ width: 200 }}><label style={lab}>Region</label>
          <select style={inp} value={region} onChange={(e) => setRegion(e.target.value)}><option value="">All regions</option>{REGIONS.map((r) => <option key={r}>{r}</option>)}</select>
        </div>
        {isAdmin && <button type="button" className="btn btn-primary" onClick={() => setFresh({ code: '', name: '', city: '', region: 'England', postcode: '', address: '', placeId: '', latitude: null, longitude: null })}>Add airport</button>}
      </div>

      {fresh && (
        <section style={box}>
          <h2 style={{ color: '#FFF', fontSize: '1.1rem', margin: '0 0 12px' }}>New airport</h2>
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(min(180px, 100%), 1fr))', gap: 12 }}>
            <div><label style={lab}>Code (3 letters)</label><input style={inp} maxLength={4} value={fresh.code} onChange={(e) => setFresh({ ...fresh, code: e.target.value.toUpperCase() })} /></div>
            <div><label style={lab}>Name</label><input style={inp} value={fresh.name} onChange={(e) => setFresh({ ...fresh, name: e.target.value })} /></div>
            <div><label style={lab}>City</label><input style={inp} value={fresh.city} onChange={(e) => setFresh({ ...fresh, city: e.target.value })} /></div>
            <div><label style={lab}>Region</label><select style={inp} value={fresh.region} onChange={(e) => setFresh({ ...fresh, region: e.target.value })}>{REGIONS.map((r) => <option key={r}>{r}</option>)}</select></div>
            <div><label style={lab}>Postcode</label><input style={inp} value={fresh.postcode} onChange={(e) => setFresh({ ...fresh, postcode: e.target.value })} /></div>
          </div>
          <div style={{ marginTop: 14 }}>
            <MapLocationBox value={{ address: fresh.address || '', placeId: fresh.placeId || '', latitude: fresh.latitude, longitude: fresh.longitude }} onChange={(m) => setFresh({ ...fresh, address: m.address, placeId: m.placeId, latitude: m.latitude, longitude: m.longitude })} />
          </div>
          <div style={{ marginTop: 12, display: 'flex', gap: 8 }}>
            <button type="button" className="btn btn-primary" disabled={busy || !fresh.code || !fresh.name} onClick={addAirport}>Add airport</button>
            <button type="button" className="btn btn-outline" onClick={() => setFresh(null)}>Cancel</button>
          </div>
        </section>
      )}

      <section style={box}>
        <div style={{ overflowX: 'auto' }}>
          <table style={{ width: '100%', borderCollapse: 'collapse', minWidth: 720 }}>
            <thead><tr><th style={th}>Code</th><th style={th}>Airport</th><th style={th}>Region</th><th style={th}>Terminals</th><th style={th}>Status</th><th style={th} /></tr></thead>
            <tbody>
              {shown.map((a) => (
                <React.Fragment key={a.id}>
                  <tr>
                    <td style={{ ...td, color: '#FFF', fontWeight: 700 }}>{a.code}</td>
                    <td style={td}>{a.name}<div style={{ color: '#888', fontSize: '0.75rem' }}>{a.city}{a.latitude !== null && a.latitude !== undefined ? ` · ${a.latitude}, ${a.longitude}` : ' · no map location'}</div></td>
                    <td style={td}>{a.region}</td>
                    <td style={td}>{a.terminals.length}</td>
                    <td style={{ ...td, color: a.active ? '#4ADE80' : '#888' }}>{a.active ? 'Offered' : 'Hidden'}</td>
                    <td style={{ ...td, textAlign: 'right' }}><button type="button" className="btn btn-outline" onClick={() => setOpen(open === a.id ? null : a.id)}>{open === a.id ? 'Close' : 'Terminals and points'}</button></td>
                  </tr>
                  {open === a.id && (
                    <tr><td colSpan={6} style={{ ...td, backgroundColor: 'rgba(215,182,93,0.05)' }}>
                      {isAdmin && (
                        <div style={{ marginBottom: 12 }}>
                          <button type="button" className="btn btn-outline" onClick={() => setEdit({ ...a })}>Edit airport details</button>{' '}
                          <button type="button" className="btn btn-outline" onClick={() => askTerminal(a)}>Add terminal</button>
                        </div>
                      )}
                      {edit && edit.id === a.id && (
                        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(min(200px, 100%), 1fr))', gap: 12, margin: '0 0 14px' }}>
                          <div><label style={lab}>Name</label><input style={inp} value={edit.name} onChange={(e) => setEdit({ ...edit, name: e.target.value })} /></div>
                          <div><label style={lab}>City</label><input style={inp} value={edit.city || ''} onChange={(e) => setEdit({ ...edit, city: e.target.value })} /></div>
                          <div><label style={lab}>Region</label><select style={inp} value={edit.region} onChange={(e) => setEdit({ ...edit, region: e.target.value })}>{REGIONS.map((r) => <option key={r}>{r}</option>)}</select></div>
                          <div><label style={lab}>Postcode</label><input style={inp} value={edit.postcode || ''} onChange={(e) => setEdit({ ...edit, postcode: e.target.value })} /></div>
                          <div style={{ gridColumn: 'span 2' }}><label style={lab}>Address used for distances</label><input style={inp} value={edit.address} onChange={(e) => setEdit({ ...edit, address: e.target.value })} /></div>
                          <div><label style={lab}>Google place id (optional)</label><input style={inp} value={edit.placeId || ''} onChange={(e) => setEdit({ ...edit, placeId: e.target.value })} /></div>
                          <label style={{ color: '#E5E7EB', display: 'flex', gap: 8, alignItems: 'center', paddingTop: 22 }}><input type="checkbox" checked={!!edit.active} onChange={(e) => setEdit({ ...edit, active: e.target.checked })} /> Offered to customers</label>
                          <div style={{ gridColumn: '1 / -1' }}>
                            <MapLocationBox value={{ address: edit.address || '', placeId: edit.placeId || '', latitude: edit.latitude ?? null, longitude: edit.longitude ?? null }} onChange={(m) => setEdit({ ...edit, address: m.address || edit.address, placeId: m.placeId, latitude: m.latitude, longitude: m.longitude })} />
                          </div>
                          <div style={{ display: 'flex', gap: 8, alignItems: 'flex-end' }}>
                            <button type="button" className="btn btn-primary" disabled={busy} onClick={saveAirport}>Save</button>
                            <button type="button" className="btn btn-outline" onClick={() => setEdit(null)}>Cancel</button>
                          </div>
                        </div>
                      )}
                      {a.terminals.map((t: Row) => (
                        <div key={t.id} style={{ border: '1px solid rgba(255,255,255,0.08)', padding: 12, marginBottom: 10 }}>
                          <div style={{ display: 'flex', justifyContent: 'space-between', gap: 8, flexWrap: 'wrap' }}>
                            <strong style={{ color: '#FFF' }}>{t.name}{!t.active && <span style={{ color: '#888', fontWeight: 400 }}> (hidden)</span>}</strong>
                            {isAdmin && (
                              <span>
                                <button type="button" className="btn btn-outline" onClick={() => addPoint(t)}>Add point</button>{' '}
                                <button type="button" className="btn btn-outline" disabled={busy} onClick={() => run(() => staffCall('PUT', `admin/airport-terminals/${t.id}`, { active: !t.active }), t.active ? 'Terminal hidden.' : 'Terminal shown.')}>{t.active ? 'Hide' : 'Show'}</button>{' '}
                                <button type="button" className="btn btn-outline" disabled={busy} onClick={async () => { if (await dlg.confirm({ title: `Delete ${t.name}?`, message: 'Its meeting and drop-off points are deleted too. Past bookings keep their addresses.', confirmLabel: 'Delete', danger: true })) run(() => staffCall('DELETE', `admin/airport-terminals/${t.id}`), 'Terminal deleted.'); }}>Delete</button>
                              </span>
                            )}
                          </div>
                          <table style={{ width: '100%', borderCollapse: 'collapse', marginTop: 8 }}>
                            <tbody>
                              {t.points.map((p: Row) => (
                                <tr key={p.id}>
                                  <td style={{ ...td, width: 190 }}>{KIND_LABEL[p.kind]}</td>
                                  <td style={td}><span style={{ color: '#FFF' }}>{p.name}</span>{!p.active && <span style={{ color: '#888' }}> (hidden)</span>}<div style={{ color: '#9AA4B2', fontSize: '0.8rem' }}>{p.address}{p.instructions ? ` · ${p.instructions}` : ''}</div></td>
                                  <td style={{ ...td, textAlign: 'right', whiteSpace: 'nowrap' }}>
                                    {isAdmin && <>
                                      <button type="button" className="btn btn-outline" onClick={() => editPoint(p)}>Edit</button>{' '}
                                      <button type="button" className="btn btn-outline" disabled={busy} onClick={() => run(() => staffCall('PUT', `admin/airport-points/${p.id}`, { active: !p.active }), p.active ? 'Point hidden.' : 'Point shown.')}>{p.active ? 'Hide' : 'Show'}</button>{' '}
                                      <button type="button" className="btn btn-outline" disabled={busy} onClick={async () => { if (await dlg.confirm({ title: `Delete ${p.name}?`, confirmLabel: 'Delete', danger: true })) run(() => staffCall('DELETE', `admin/airport-points/${p.id}`), 'Point deleted.'); }}>Delete</button>
                                    </>}
                                  </td>
                                </tr>
                              ))}
                              {t.points.length === 0 && <tr><td style={td} colSpan={3}>No points yet.</td></tr>}
                            </tbody>
                          </table>
                        </div>
                      ))}
                      {a.terminals.length === 0 && <p style={{ color: '#9AA4B2' }}>No terminals yet.</p>}
                    </td></tr>
                  )}
                </React.Fragment>
              ))}
              {shown.length === 0 && <tr><td style={td} colSpan={6}>No airports match.</td></tr>}
            </tbody>
          </table>
        </div>
      </section>
    </div>
  );
}
