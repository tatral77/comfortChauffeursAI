'use client';

import React, { useCallback, useEffect, useState } from 'react';
import { getBookingReviews, submitReview, editReview, withdrawReview } from '@/lib/reviewsApi';
import { useDialogs } from '@/components/DialogProvider';

const CATS: Array<[string, string]> = [['punctuality_rating', 'Punctuality'], ['professionalism_rating', 'Professionalism'], ['vehicle_condition_rating', 'Vehicle condition'], ['comfort_rating', 'Comfort']];

function Stars({ value, onChange, label }: { value: number; onChange: (n: number) => void; label: string }) {
  return (
    <div role="radiogroup" aria-label={label} style={{ display: 'inline-flex', gap: '4px' }}>
      {[1, 2, 3, 4, 5].map((n) => (
        <button key={n} type="button" role="radio" aria-checked={value === n} aria-label={`${n} star${n > 1 ? 's' : ''}`} onClick={() => onChange(n)}
          style={{ background: 'none', border: 'none', cursor: 'pointer', fontSize: '1.6rem', lineHeight: 1, color: n <= value ? '#D7B65D' : 'rgba(128,128,128,0.5)', padding: '2px' }}>
          ★
        </button>
      ))}
    </div>
  );
}

/** Customer rating for each completed vehicle/journey of a booking. */
export default function ReviewPanel({ reference }: { reference: string }) {
  const dlg = useDialogs();
  const [data, setData] = useState<any | null>(null);
  const [msg, setMsg] = useState('');
  const [open, setOpen] = useState<string | null>(null);
  const [form, setForm] = useState<any>({ rating: 0, comment: '' });
  const [busy, setBusy] = useState(false);

  const load = useCallback(async () => {
    try { setData(await getBookingReviews(reference)); } catch { setData(null); }
  }, [reference]);
  useEffect(() => { load(); }, [load]);

  if (!data || !data.jobs.some((j: any) => j.canReview || j.review)) return null;

  const start = (j: any) => {
    setOpen(j.jobId);
    setMsg('');
    setForm(j.review ? { rating: j.review.rating, punctuality_rating: j.review.punctuality, professionalism_rating: j.review.professionalism, vehicle_condition_rating: j.review.vehicleCondition, comfort_rating: j.review.comfort, comment: j.review.comment || '', editing: true } : { rating: 0, comment: '' });
  };

  async function send(e: React.FormEvent, j: any) {
    e.preventDefault();
    if (!form.rating) { setMsg('Please choose a star rating.'); return; }
    setBusy(true);
    setMsg('');
    const body: Record<string, unknown> = { rating: form.rating, comment: form.comment || undefined };
    for (const [k] of CATS) if (form[k]) body[k] = form[k];
    try {
      if (form.editing) await editReview(j.jobId, body); else await submitReview(j.jobId, body);
      setOpen(null);
      setMsg('Thank you. Your rating has been saved.');
      await load();
    } catch (err: any) {
      setMsg(err.message || 'Could not save your rating.');
    } finally {
      setBusy(false);
    }
  }

  async function remove(j: any) {
    if (!(await dlg.confirm({ title: 'Withdraw your rating', message: 'Your comment will be erased and the rating will no longer count.', confirmLabel: 'Withdraw rating', danger: true }))) return;
    try { await withdrawReview(j.jobId); setMsg('Your rating was withdrawn.'); await load(); } catch (err: any) { setMsg(err.message); }
  }

  return (
    <section aria-label="Rate your chauffeur" style={{ marginTop: '24px' }}>
      <h3 style={{ margin: '0 0 6px 0' }}>Rate your chauffeur</h3>
      {msg && <div role="status" style={{ margin: '6px 0', fontSize: '0.9rem' }}>{msg}</div>}
      {data.jobs.map((j: any) => (
        <div key={j.jobId} style={{ border: '1px solid rgba(128,128,128,0.35)', borderRadius: '8px', padding: '12px', marginBottom: '10px' }}>
          <strong>{j.vehicle || 'Your journey'}{j.chauffeur ? ` with ${j.chauffeur}` : ''}</strong>
          {j.review && open !== j.jobId && (
            <div style={{ marginTop: '6px' }}>
              <div aria-label={`${j.review.rating} out of 5`}>{'★'.repeat(j.review.rating)}{'☆'.repeat(5 - j.review.rating)} <small>({j.review.status})</small></div>
              {j.review.comment && <p style={{ margin: '4px 0' }}>{j.review.comment}</p>}
              <div style={{ display: 'flex', gap: '8px', flexWrap: 'wrap' }}>
                {j.review.canEdit && <button type="button" onClick={() => start(j)} className="btn">Edit until {new Date(j.review.canEditUntil).toLocaleString('en-GB', { dateStyle: 'medium', timeStyle: 'short' })}</button>}
                {j.review.status !== 'withdrawn' && <button type="button" onClick={() => remove(j)} className="btn">Withdraw</button>}
              </div>
            </div>
          )}
          {!j.review && !j.canReview && <p style={{ margin: '6px 0', fontSize: '0.85rem', opacity: 0.75 }}>{j.reason}</p>}
          {!j.review && j.canReview && open !== j.jobId && <div><button type="button" onClick={() => start(j)} className="btn btn-primary" style={{ marginTop: '6px' }}>Rate this journey</button></div>}
          {open === j.jobId && (
            <form onSubmit={(e) => send(e, j)} style={{ display: 'grid', gap: '10px', marginTop: '8px' }}>
              <div><div style={{ fontSize: '0.85rem' }}>Overall</div><Stars label="Overall rating" value={form.rating} onChange={(n) => setForm({ ...form, rating: n })} /></div>
              <details>
                <summary style={{ cursor: 'pointer', fontSize: '0.85rem' }}>Rate the details (optional)</summary>
                {CATS.map(([k, label]) => (
                  <div key={k} style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '8px', padding: '4px 0' }}>
                    <span style={{ fontSize: '0.85rem' }}>{label}</span><Stars label={label} value={form[k] || 0} onChange={(n) => setForm({ ...form, [k]: n })} />
                  </div>
                ))}
              </details>
              <label style={{ fontSize: '0.85rem' }}>Comments (optional)
                <textarea rows={3} maxLength={2000} value={form.comment} onChange={(e) => setForm({ ...form, comment: e.target.value })} style={{ width: '100%', padding: '8px' }} />
              </label>
              <p style={{ margin: 0, fontSize: '0.78rem', opacity: 0.75 }}>Your chauffeur sees your rating and comment without your name. Comfort Chauffeurs staff can see who wrote it.</p>
              <div style={{ display: 'flex', gap: '8px' }}>
                <button type="submit" disabled={busy} className="btn btn-primary">{busy ? 'Saving...' : form.editing ? 'Save changes' : 'Send rating'}</button>
                <button type="button" onClick={() => setOpen(null)} className="btn">Cancel</button>
              </div>
            </form>
          )}
        </div>
      ))}
    </section>
  );
}
