'use client';

import React, { useCallback, useEffect, useState } from 'react';
import { getSupplierOpportunities, acceptSupplierOpportunity, withdrawSupplierResponse } from '@/lib/api';

const gbp = (p: number) => `£${(p / 100).toFixed(2)}`;
const when = (iso: string) => new Date(iso).toLocaleString('en-GB', { timeZone: 'Europe/London', dateStyle: 'medium', timeStyle: 'short' });
const card: React.CSSProperties = { background: '#161C24', border: '1px solid #28313E', borderRadius: '10px', padding: '18px' };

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

  async function accept(o: any) {
    setBusy(o.id);
    setNotice('');
    setError('');
    try {
      const r = await acceptSupplierOpportunity(o.id);
      setNotice(r.message || 'Done.');
    } catch (e: any) {
      setError(e.message || 'Could not accept this job.');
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
      {!data && !error && <div style={{ color: '#D7B65D' }}>Loading...</div>}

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
            <div style={{ color: '#9CA3AF', fontSize: '0.8rem', marginTop: '6px' }}>
              Customer payment: {o.customerPaymentCollector === 'supplier' ? 'you collect it' : o.customerPaymentCollector === 'company' ? 'Comfort Chauffeurs collects it' : 'to be confirmed'}
            </div>
            {o.mode === 'fixed_rate' ? (
              <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', flexWrap: 'wrap', gap: '10px', marginTop: '14px' }}>
                <div style={{ color: '#81C784', fontWeight: 800, fontSize: '1.2rem' }}>{o.offeredSupplierPricePence != null ? gbp(o.offeredSupplierPricePence) : ''}</div>
                {o.myResponse === 'submitted' ? (
                  <div style={{ display: 'flex', gap: '10px', alignItems: 'center' }}>
                    <span style={{ color: '#D7B65D' }}>Accepted, waiting for approval</span>
                    <button disabled={busy === o.id} onClick={() => withdraw(o)} style={{ background: 'transparent', border: '1px solid #4B5563', color: '#9CA3AF', padding: '6px 12px', borderRadius: '6px', cursor: 'pointer' }}>Withdraw</button>
                  </div>
                ) : (
                  <button disabled={busy !== null} onClick={() => accept(o)} style={{ background: '#D7B65D', color: '#0E1217', fontWeight: 700, border: 'none', padding: '10px 20px', borderRadius: '6px', cursor: busy ? 'not-allowed' : 'pointer' }}>
                    {busy === o.id ? 'Sending...' : o.acceptanceMethod === 'first_accept' ? 'Accept this job' : 'Accept (needs approval)'}
                  </button>
                )}
              </div>
            ) : (
              <div style={{ color: '#D7B65D', marginTop: '14px' }}>
                {o.mode === 'target_price' && o.targetPricePence != null ? `Target price ${gbp(o.targetPricePence)}. ` : ''}
                This job needs a price quotation. Submitting quotations arrives in the next update.
              </div>
            )}
          </div>
        ))}
      </div>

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
