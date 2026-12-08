'use client';

import React, { useCallback, useEffect, useState } from 'react';
import { getSupplierOpportunities, acceptSupplierOpportunity, withdrawSupplierResponse, getSupplierOptions, submitSupplierQuotation } from '@/lib/api';
import { LoadingState } from '@/components/LoadingState';
import { DateTimeInput } from '@/components/DateTimeInput';

const gbp = (p: number) => `£${(p / 100).toFixed(2)}`;
const when = (iso: string) => new Date(iso).toLocaleString('en-GB', { timeZone: 'Europe/London', dateStyle: 'medium', timeStyle: 'short' });
const lab: React.CSSProperties = { color: '#9CA3AF', fontSize: '0.8rem', display: 'grid', gap: '4px' };
const fld: React.CSSProperties = { padding: '8px', background: '#1F2937', border: '1px solid #374151', color: '#F3F4F6', borderRadius: '6px' };
const card: React.CSSProperties = { background: '#161C24', border: '1px solid #28313E', borderRadius: '10px', padding: '18px' };

interface VehicleOption { id: string; registration: string; make: string; model: string }
interface ApplyOptions { vehicles: VehicleOption[] }
interface ApplyTarget { id: string; reference: string; mode?: string; offeredSupplierPricePence?: number | null; includedCharges?: { congestionCharge?: boolean; parking?: boolean; tolls?: boolean } }
/** What the published rate already covers, shown before the chauffeur applies. */
function IncludedCharges({ c }: { c?: { congestionCharge?: boolean; parking?: boolean; tolls?: boolean } }) {
  const names = [c?.congestionCharge && 'congestion charge', c?.parking && 'parking fees', c?.tolls && 'tolls'].filter(Boolean) as string[];
  return (
    <div style={{ color: names.length ? '#FBBF24' : '#9CA3AF', fontSize: '0.85rem', marginTop: '6px' }}>
      {names.length ? `Included in this rate (not paid on top): ${names.join(', ')}.` : 'Nothing extra is included: congestion charge, parking and tolls are paid back when approved.'}
    </div>
  );
}

/**
 * Jobs offered to a supplier. The list refreshes every 20 seconds, so a job awarded elsewhere leaves "Available" and shows
 * a temporary "Assigned" card. Customer details and exact addresses are never part of this data.
 */
export default function SupplierOpportunities({ title }: { title: string }) {
  const [data, setData] = useState<{ available: any[]; recentlyAssigned: any[] } | null>(null);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [busy, setBusy] = useState<string | null>(null);

  const load = useCallback(async (quiet = false) => {
    try {
      setData(await getSupplierOpportunities());
      setError('');
    } catch (e: any) {
      if (!quiet) setError(e.message || 'Could not load jobs.');
    }
  }, []);

  useEffect(() => {
    load();
    const t = setInterval(() => load(true), 20000);
    return () => clearInterval(t);
  }, [load]);

  // Applying at the published rate: the chauffeur first picks which of their approved vehicles will do the job.
  const [applying, setApplying] = useState<ApplyTarget | null>(null);
  const [applyOptions, setApplyOptions] = useState<ApplyOptions | null>(null);
  const [applyVehicle, setApplyVehicle] = useState('');

  async function openApply(o: ApplyTarget) {
    setApplying(o);
    setApplyOptions(null);
    setApplyVehicle('');
    try {
      const opts = await getSupplierOptions(o.id);
      setApplyOptions(opts);
      setApplyVehicle(opts.vehicles[0]?.id || '');
    } catch (e: any) {
      setError(e.message || 'Could not load your vehicles.');
      setApplying(null);
    }
  }

  async function accept(o: ApplyTarget, vehicleId?: string) {
    setBusy(o.id);
    setNotice('');
    setError('');
    try {
      const r = await acceptSupplierOpportunity(o.id, vehicleId);
      setNotice(r.message || 'Done.');
      setApplying(null);
    } catch (e: any) {
      setError(e.message || 'Could not accept this job.');
    } finally {
      setBusy(null);
      load(true);
    }
  }

  // ---- quotation form
  const [quoting, setQuoting] = useState<ApplyTarget | null>(null);
  const [options, setOptions] = useState<any | null>(null);
  const emptyForm = { pounds: '', vat: 'not_registered', vehicle: '', chauffeur: '', waiting: '', included: '', conditions: '', notes: '', expires: '', available: false };
  const [form, setForm] = useState(emptyForm);

  async function openQuote(o: ApplyTarget) {
    setApplying(null);
    setQuoting(o);
    setForm(o.mode === 'fixed_rate' ? { ...emptyForm, available: true } : emptyForm);
    setOptions(null);
    try {
      const opts = await getSupplierOptions(o.id);
      setOptions(opts);
      setForm((f) => ({ ...f, vehicle: opts.vehicles[0]?.id || '' }));
    } catch (e: any) {
      setError(e.message || 'Could not load your vehicles.');
      setQuoting(null);
    }
  }

  const netPence = form.pounds.trim() === '' ? NaN : Math.round(Number(form.pounds) * 100);
  const vatPence = form.vat === 'registered' && Number.isFinite(netPence) ? Math.round((netPence * 20) / 100) : 0;

  async function sendQuote(e: React.FormEvent) {
    e.preventDefault();
    if (!quoting) return;
    setBusy(quoting.id);
    setError('');
    try {
      const r = await submitSupplierQuotation(quoting.id, {
        net_price_pence: netPence,
        vat_status: form.vat,
        proposed_vehicle_id: form.vehicle || undefined,
        proposed_chauffeur_id: form.chauffeur || undefined,
        availability_confirmed: form.available,
        included_waiting_minutes: form.waiting === '' ? undefined : Number(form.waiting),
        included_distance_or_hours: form.included || undefined,
        additional_charge_conditions: form.conditions || undefined,
        notes: form.notes || undefined,
        expires_at: form.expires ? new Date(form.expires).toISOString() : undefined
      });
      setNotice(`Quotation sent: ${gbp(r.totalPricePence)} including VAT (revision ${r.revision}). You can change it until the job is awarded.`);
      setQuoting(null);
    } catch (err: any) {
      setError(err.message || 'Could not send the quotation.');
    } finally {
      setBusy(null);
      load(true);
    }
  }

  async function withdraw(o: any) {
    setBusy(o.id);
    try {
      await withdrawSupplierResponse(o.id);
      setNotice('Your response was withdrawn.');
    } catch (e: any) {
      setError(e.message || 'Could not withdraw.');
    } finally {
      setBusy(null);
      load(true);
    }
  }

  return (
    <div>
      <h1 style={{ fontFamily: 'Taviraj, serif', fontSize: '2rem', color: '#D7B65D', margin: '0 0 6px 0' }}>{title}</h1>
      <p style={{ color: '#9CA3AF', margin: '0 0 22px 0' }}>
        Jobs for your approved vehicles. Full addresses and passenger details are shared only once a job is yours.
      </p>

      {notice && <div role="status" style={{ background: '#064E3B', color: '#A7F3D0', padding: '12px 16px', borderRadius: '6px', marginBottom: '16px' }}>{notice}</div>}
      {error && <div role="alert" style={{ background: '#450A0A', color: '#FCA5A5', padding: '12px 16px', borderRadius: '6px', marginBottom: '16px' }}>{error}</div>}
      {!data && !error && <LoadingState message="Loading..." />}

      {data && data.available.length === 0 && <div style={{ ...card, color: '#9CA3AF', textAlign: 'center' }}>No jobs are available right now. This page updates by itself.</div>}

      <div style={{ display: 'grid', gap: '14px' }}>
        {data?.available.map((o) => (
          <div key={o.id} style={card}>
            <div style={{ display: 'flex', justifyContent: 'space-between', flexWrap: 'wrap', gap: '8px' }}>
              <strong style={{ color: '#D7B65D' }}>{o.reference}</strong>
              <span style={{ color: '#9CA3AF', fontSize: '0.8rem' }}>
                {o.mode === 'fixed_rate' ? 'FIXED RATE' : o.mode === 'target_price' ? 'QUOTATION (TARGET PRICE)' : 'QUOTATION'}
                {o.deadline ? ` • closes ${when(o.deadline)}` : ''}
              </span>
            </div>
            <div style={{ color: '#F3F4F6', fontSize: '1.05rem', fontWeight: 700, margin: '6px 0' }}>{when(o.pickupAt)}</div>
            <div style={{ color: '#E5E7EB' }}>{o.pickupArea} &rarr; {o.destinationArea}</div>
            <div style={{ color: '#9CA3AF', fontSize: '0.85rem', marginTop: '6px' }}>
              {o.vehicle?.name || o.vehicle?.category} &bull; {o.passengers} passengers &bull; {o.largeSuitcases} large bags, {o.cabinBags} cabin bags
              {o.estimatedDurationMinutes ? ` • about ${Math.round((o.estimatedDurationMinutes / 60) * 10) / 10} h` : ''}
            </div>
            {o.instructions && <div style={{ color: '#D1D5DB', fontSize: '0.85rem', marginTop: '6px' }}>{o.instructions}</div>}
            <IncludedCharges c={o.includedCharges} />
            <div style={{ color: '#9CA3AF', fontSize: '0.8rem', marginTop: '6px' }}>
              Customer payment: {o.customerPaymentCollector === 'supplier' ? 'you collect it' : o.customerPaymentCollector === 'company' ? 'Comfort Chauffeurs collects it' : 'to be confirmed'}
            </div>
            {o.mode === 'fixed_rate' ? (
              <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', flexWrap: 'wrap', gap: '10px', marginTop: '14px' }}>
                <div style={{ color: '#81C784', fontWeight: 800, fontSize: '1.2rem' }}>{o.offeredSupplierPricePence != null ? gbp(o.offeredSupplierPricePence) : ''}</div>
                {o.myResponse === 'submitted' || o.myResponse === 'revised' ? (
                  <div style={{ display: 'flex', gap: '10px', alignItems: 'center' }}>
                    <span style={{ color: '#D7B65D' }}>Applied, waiting for the office</span>
                    <button disabled={busy !== null} onClick={() => openApply(o)} style={{ background: 'transparent', border: '1px solid #4B5563', color: '#D7B65D', padding: '6px 12px', borderRadius: '6px', cursor: 'pointer' }}>Change</button>
                    <button disabled={busy === o.id} onClick={() => withdraw(o)} style={{ background: 'transparent', border: '1px solid #4B5563', color: '#9CA3AF', padding: '6px 12px', borderRadius: '6px', cursor: 'pointer' }}>Withdraw</button>
                  </div>
                ) : (
                  <button disabled={busy !== null} onClick={() => openApply(o)} style={{ background: '#D7B65D', color: '#0E1217', fontWeight: 700, border: 'none', padding: '10px 20px', borderRadius: '6px', cursor: busy ? 'not-allowed' : 'pointer' }}>
                    {o.acceptanceMethod === 'first_accept' ? 'Take this job' : 'Apply for this job'}
                  </button>
                )}
              </div>
            ) : (
              <div style={{ marginTop: '14px' }}>
                {o.mode === 'target_price' && o.targetPricePence != null && <div style={{ color: '#D7B65D', marginBottom: '8px' }}>Target price {gbp(o.targetPricePence)}. Other prices are welcome.</div>}
                {o.myResponse && <div style={{ color: '#D7B65D', marginBottom: '8px' }}>Your quotation: {String(o.myResponse).replace('submitted', 'sent').replace('revised', 'revised, sent')}. You can change or withdraw it until the job is awarded.</div>}
                <div style={{ display: 'flex', gap: '10px', flexWrap: 'wrap' }}>
                  <button disabled={busy !== null} onClick={() => openQuote(o)} style={{ background: '#D7B65D', color: '#0E1217', fontWeight: 700, border: 'none', padding: '10px 20px', borderRadius: '6px', cursor: 'pointer' }}>
                    {o.myResponse ? 'Change my quotation' : 'Send a quotation'}
                  </button>
                  {o.myResponse && <button disabled={busy === o.id} onClick={() => withdraw(o)} style={{ background: 'transparent', border: '1px solid #4B5563', color: '#9CA3AF', padding: '10px 16px', borderRadius: '6px', cursor: 'pointer' }}>Withdraw</button>}
                </div>
              </div>
            )}
          </div>
        ))}
      </div>


      {applying && (
        <div role="dialog" aria-modal="true" aria-label="Apply for this job" style={{ position: 'fixed', inset: 0, background: 'rgba(0,0,0,0.7)', display: 'flex', alignItems: 'center', justifyContent: 'center', zIndex: 100, padding: '16px' }}>
          <div style={{ background: '#161C24', border: '1px solid #374151', borderRadius: '12px', padding: '24px', width: '100%', maxWidth: '480px', display: 'grid', gap: '12px' }}>
            <h3 style={{ color: '#F3F4F6', margin: 0 }}>Apply for {applying.reference}</h3>
            <div style={{ color: '#E5E7EB' }}>Published rate: <strong style={{ color: '#81C784' }}>{applying.offeredSupplierPricePence != null ? gbp(applying.offeredSupplierPricePence) : '-'}</strong></div>
            <IncludedCharges c={applying.includedCharges} />
            {!applyOptions ? <LoadingState message="Loading your vehicles..." /> : (
              <>
                <label style={lab}>Vehicle you will drive
                  <select value={applyVehicle} onChange={(e) => setApplyVehicle(e.target.value)} style={fld}>
                    {applyOptions.vehicles.length === 0 && <option value="">No approved vehicle fits this job</option>}
                    {applyOptions.vehicles.map((v) => <option key={v.id} value={v.id}>{v.registration} - {v.make} {v.model}</option>)}
                  </select>
                </label>
                <button disabled={busy !== null || !applyVehicle} onClick={() => accept(applying, applyVehicle)} style={{ background: '#D7B65D', color: '#0E1217', fontWeight: 700, border: 'none', padding: '10px 18px', borderRadius: '6px', cursor: 'pointer', opacity: !applyVehicle ? 0.5 : 1 }}>
                  {busy === applying.id ? 'Sending...' : `Accept ${applying.offeredSupplierPricePence != null ? gbp(applying.offeredSupplierPricePence) : 'the rate'}`}
                </button>
                <button disabled={busy !== null} onClick={() => openQuote(applying)} style={{ background: 'transparent', border: '1px solid #D7B65D', color: '#D7B65D', padding: '10px 18px', borderRadius: '6px', cursor: 'pointer' }}>
                  Propose a different rate
                </button>
              </>
            )}
            <button type="button" onClick={() => setApplying(null)} style={{ background: 'transparent', border: '1px solid #4B5563', color: '#9CA3AF', padding: '8px 16px', borderRadius: '6px', cursor: 'pointer' }}>Cancel</button>
          </div>
        </div>
      )}

      {quoting && (
        <div role="dialog" aria-modal="true" aria-label="Send a quotation" style={{ position: 'fixed', inset: 0, background: 'rgba(0,0,0,0.7)', display: 'flex', alignItems: 'center', justifyContent: 'center', zIndex: 100, padding: '16px' }}>
          <form onSubmit={sendQuote} style={{ background: '#161C24', border: '1px solid #374151', borderRadius: '12px', padding: '24px', width: '100%', maxWidth: '560px', maxHeight: '92vh', overflowY: 'auto', display: 'grid', gap: '12px' }}>
            <h3 style={{ color: '#F3F4F6', margin: 0 }}>Quotation for {quoting.reference}</h3>
            {!options ? <LoadingState message="Loading your vehicles..." /> : (
              <>
                <label style={lab}>{quoting.mode === 'fixed_rate' ? 'The rate you propose (£)' : 'Your price before VAT (£)'}
                  <input required inputMode="decimal" value={form.pounds} onChange={(e) => setForm({ ...form, pounds: e.target.value })} placeholder="150.00" style={fld} />
                </label>
                <label style={lab}>VAT
                  <select value={form.vat} onChange={(e) => setForm({ ...form, vat: e.target.value })} style={fld}>
                    <option value="not_registered">I am not VAT registered</option>
                    <option value="registered">I am VAT registered (20% added)</option>
                  </select>
                </label>
                {Number.isFinite(netPence) && netPence > 0 && (
                  <div style={{ color: '#E5E7EB' }}>Total including VAT: <strong style={{ color: '#81C784' }}>{gbp(netPence + vatPence)}</strong>{vatPence > 0 ? ` (VAT ${gbp(vatPence)})` : ''}. We compare suppliers on this total.</div>
                )}
                <label style={lab}>Vehicle
                  <select value={form.vehicle} onChange={(e) => setForm({ ...form, vehicle: e.target.value })} style={fld}>
                    <option value="">Not decided yet</option>
                    {options.vehicles.map((v: any) => <option key={v.id} value={v.id}>{v.registration} - {v.make} {v.model}</option>)}
                  </select>
                </label>
                <label style={lab}>Driver, if known
                  <select value={form.chauffeur} onChange={(e) => setForm({ ...form, chauffeur: e.target.value })} style={fld}>
                    <option value="">To be named later</option>
                    {options.chauffeurs.map((c: any) => <option key={c.id} value={c.id}>{c.callsign} - {c.name}</option>)}
                  </select>
                </label>
                <label style={lab}>Waiting time included (minutes)
                  <input type="number" min={0} value={form.waiting} onChange={(e) => setForm({ ...form, waiting: e.target.value })} style={fld} />
                </label>
                <label style={lab}>Miles or hours included
                  <input value={form.included} onChange={(e) => setForm({ ...form, included: e.target.value })} placeholder="e.g. up to 40 miles" style={fld} />
                </label>
                <label style={lab}>Extra charges that could apply
                  <textarea rows={2} value={form.conditions} onChange={(e) => setForm({ ...form, conditions: e.target.value })} style={fld} />
                </label>
                <label style={lab}>Notes
                  <textarea rows={2} value={form.notes} onChange={(e) => setForm({ ...form, notes: e.target.value })} style={fld} />
                </label>
                <label style={lab}>Price valid until (optional)
                  <DateTimeInput value={form.expires} onChange={(e) => setForm({ ...form, expires: e.target.value })} style={fld} />
                </label>
                <label style={{ color: '#E5E7EB', display: 'flex', gap: '8px', alignItems: 'center' }}>
                  <input type="checkbox" checked={form.available} onChange={(e) => setForm({ ...form, available: e.target.checked })} /> I confirm I am available for this job
                </label>
                <div style={{ display: 'flex', justifyContent: 'flex-end', gap: '10px' }}>
                  <button type="button" onClick={() => setQuoting(null)} style={{ background: 'transparent', border: '1px solid #4B5563', color: '#9CA3AF', padding: '8px 16px', borderRadius: '6px', cursor: 'pointer' }}>Cancel</button>
                  <button type="submit" disabled={busy !== null || !form.available || !(netPence > 0)} style={{ background: '#D7B65D', color: '#0E1217', fontWeight: 700, border: 'none', padding: '8px 18px', borderRadius: '6px', cursor: 'pointer', opacity: !form.available || !(netPence > 0) ? 0.5 : 1 }}>Send quotation</button>
                </div>
              </>
            )}
          </form>
        </div>
      )}

      {data && data.recentlyAssigned.length > 0 && (
        <>
          <h2 style={{ color: '#D7B65D', fontSize: '1rem', letterSpacing: '0.1em', margin: '28px 0 10px 0' }}>RECENTLY ASSIGNED</h2>
          <div style={{ display: 'grid', gap: '10px' }}>
            {data.recentlyAssigned.map((c) => (
              <div key={c.id} style={{ ...card, opacity: 0.85 }}>
                <div style={{ display: 'flex', justifyContent: 'space-between' }}>
                  <strong style={{ color: '#9CA3AF' }}>{c.reference}</strong>
                  <span style={{ color: '#9CA3AF', fontSize: '0.75rem', letterSpacing: '0.1em' }}>ASSIGNED</span>
                </div>
                {c.pickupAt && <div style={{ color: '#E5E7EB', marginTop: '4px' }}>{when(c.pickupAt)} &bull; {c.pickupArea} &rarr; {c.destinationArea}</div>}
                <div style={{ color: '#9CA3AF', fontSize: '0.85rem', marginTop: '4px' }}>{c.message}</div>
              </div>
            ))}
          </div>
        </>
      )}
    </div>
  );
}
