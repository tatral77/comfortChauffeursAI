'use client';

import React, { useCallback, useEffect, useState } from 'react';
import { listRideReviews, getRideReviewHistory, moderateRideReview } from '@/lib/reviewsApi';
import { useDialogs } from '@/components/DialogProvider';
import { useLiveTick } from '@/lib/useLiveTick';

const panel: React.CSSProperties = { background: '#12171B', border: '1px solid #28313E', borderRadius: '10px', padding: '16px' };
const btn: React.CSSProperties = { padding: '4px 10px', background: '#1F2937', border: '1px solid #374151', color: '#F3F4F6', borderRadius: '6px', fontSize: '0.75rem', cursor: 'pointer' };
const inp: React.CSSProperties = { padding: '6px', background: '#1F2937', border: '1px solid #374151', color: '#F3F4F6', borderRadius: '6px' };
const stars = (n: number) => '★'.repeat(n) + '☆'.repeat(5 - n);

export default function RideReviewsPage() {
  const dlg = useDialogs();
  const [filters, setFilters] = useState({ status: '', max_rating: '' });
  const [data, setData] = useState<any | null>(null);
  const [history, setHistory] = useState<Record<string, any>>({});
  const [msg, setMsg] = useState('');

  const load = useCallback(async () => {
    try { setData(await listRideReviews(filters)); } catch (e: any) { setMsg(e.message); }
  }, [filters]);
  const tick = useLiveTick();
  useEffect(() => { load(); }, [load, tick]);

  async function act(id: string, action: 'hide' | 'restore' | 'dismiss') {
    const reason = await dlg.prompt({ title: `${action.charAt(0).toUpperCase()}${action.slice(1)} this review`, message: 'The reason is kept in the moderation history. You cannot change the customer\'s words or stars.', inputLabel: 'Reason', required: true, confirmLabel: action.charAt(0).toUpperCase() + action.slice(1), danger: action === 'hide' });
    if (!reason) return;
    try { await moderateRideReview(id, action, reason); setMsg('Done.'); await load(); setHistory({ ...history, [id]: await getRideReviewHistory(id) }); } catch (e: any) { setMsg(e.message); }
  }
  async function showHistory(id: string) {
    try { setHistory({ ...history, [id]: await getRideReviewHistory(id) }); } catch (e: any) { setMsg(e.message); }
  }

  return (
    <div>
      <h1 style={{ fontFamily: 'Taviraj, serif', fontSize: '2rem', color: '#F3F4F6', margin: 0 }}>Ride Reviews</h1>
      <p style={{ color: '#9CA3AF', margin: '4px 0 16px 0' }}>Customer ratings of completed journeys. You can hide, restore or dismiss a report; the customer's stars and words can never be edited.</p>
      {msg && <div role="status" style={{ color: '#FBBF24', marginBottom: '10px' }}>{msg}</div>}
      {data && (
        <div style={{ ...panel, marginBottom: '14px', display: 'flex', gap: '24px', flexWrap: 'wrap', alignItems: 'center' }}>
          <div><div style={{ color: '#9CA3AF', fontSize: '0.75rem' }}>Average</div><strong style={{ fontSize: '1.6rem', color: '#D7B65D' }}>{data.overall.average ?? '-'}</strong> <span style={{ color: '#9CA3AF' }}>from {data.overall.reviews} reviews</span></div>
          <div style={{ color: '#E5E7EB', fontSize: '0.85rem' }}>{[5, 4, 3, 2, 1].map((n) => <span key={n} style={{ marginRight: '12px' }}>{n}★ {data.distribution[n] || 0}</span>)}</div>
          <div style={{ color: '#9CA3AF', fontSize: '0.8rem' }}>Low-rating alert at {data.settings.lowRatingThreshold}★ or below. Rating window {data.settings.submissionWindowDays} days; editing {data.settings.editWindowHours} hours.</div>
        </div>
      )}
      <div style={{ display: 'flex', gap: '10px', marginBottom: '12px' }}>
        <label style={{ color: '#9CA3AF', fontSize: '0.8rem' }}>Status <select style={inp} value={filters.status} onChange={(e) => setFilters({ ...filters, status: e.target.value })}><option value="">All</option><option value="published">Published</option><option value="reported">Reported</option><option value="hidden">Hidden</option></select></label>
        <label style={{ color: '#9CA3AF', fontSize: '0.8rem' }}>Rating <select style={inp} value={filters.max_rating} onChange={(e) => setFilters({ ...filters, max_rating: e.target.value })}><option value="">Any</option><option value="2">2★ or below</option><option value="3">3★ or below</option></select></label>
      </div>
      <div style={{ display: 'grid', gap: '10px' }}>
        {data?.reviews.length === 0 && <div style={{ color: '#9CA3AF' }}>No reviews.</div>}
        {data?.reviews.map((r: any) => (
          <div key={r.id} style={{ ...panel, borderColor: r.low ? '#7F1D1D' : r.status === 'reported' ? '#92400E' : '#28313E' }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', flexWrap: 'wrap', gap: '8px' }}>
              <div><span style={{ color: '#D7B65D' }}>{stars(r.rating)}</span> <strong>{r.bookingReference}</strong> <span style={{ color: '#9CA3AF' }}>by {r.customer || 'customer'} for {r.chauffeur || 'unknown chauffeur'}{r.supplier ? ` (${r.supplier})` : ''}</span></div>
              <div style={{ color: r.status === 'published' ? '#34D399' : '#FBBF24', fontSize: '0.8rem' }}>{r.status}{r.withdrawnByCustomer ? ' (withdrawn by customer)' : ''}{r.editCount ? `, edited ${r.editCount}x` : ''}</div>
            </div>
            {(r.punctuality || r.professionalism || r.vehicleCondition || r.comfort) && <div style={{ color: '#9CA3AF', fontSize: '0.78rem' }}>Punctuality {r.punctuality ?? '-'} • Professionalism {r.professionalism ?? '-'} • Vehicle {r.vehicleCondition ?? '-'} • Comfort {r.comfort ?? '-'}</div>}
            {r.comment && <p style={{ margin: '6px 0', color: '#E5E7EB' }}>{r.comment}</p>}
            {r.reportedReason && <div style={{ color: '#FBBF24', fontSize: '0.8rem' }}>Reported by {r.reportedBy}: {r.reportedReason}</div>}
            <div style={{ display: 'flex', gap: '6px', marginTop: '8px', flexWrap: 'wrap' }}>
              {r.status === 'reported' && <button style={btn} onClick={() => act(r.id, 'dismiss')}>Dismiss report</button>}
              {r.status !== 'hidden' && <button style={btn} onClick={() => act(r.id, 'hide')}>Hide</button>}
              {r.status === 'hidden' && !r.withdrawnByCustomer && <button style={btn} onClick={() => act(r.id, 'restore')}>Restore</button>}
              <button style={btn} onClick={() => showHistory(r.id)}>History</button>
            </div>
            {history[r.id] && (
              <div style={{ marginTop: '8px', fontSize: '0.78rem', color: '#9CA3AF' }}>
                {history[r.id].moderation.length === 0 ? 'No moderation yet.' : history[r.id].moderation.map((m: any, i: number) => <div key={i}>{new Date(m.created_at).toLocaleString('en-GB')} – {m.action} by {m.actor || 'customer'}: {m.reason}</div>)}
                {history[r.id].customerVersions.length > 1 && <div>The customer has changed this review {history[r.id].customerVersions.length - 1} time(s).</div>}
              </div>
            )}
          </div>
        ))}
      </div>
    </div>
  );
}
