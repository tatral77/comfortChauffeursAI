'use client';

import React, { useCallback, useEffect, useState } from 'react';
import { dispatchRequest } from '@/lib/api';
import { useLiveTick } from '@/lib/useLiveTick';

const panel: React.CSSProperties = { background: '#12171B', border: '1px solid #28313E', borderRadius: '10px', padding: '16px' };
const btn: React.CSSProperties = { padding: '4px 10px', background: '#1F2937', border: '1px solid #374151', color: '#F3F4F6', borderRadius: '6px', cursor: 'pointer' };
const gold: React.CSSProperties = { ...btn, background: '#D7B65D', color: '#0E1217', border: 'none', fontWeight: 700 };
const inp: React.CSSProperties = { padding: '6px', background: '#1F2937', border: '1px solid #374151', color: '#F3F4F6', borderRadius: '6px' };
const gbp = (p?: number | null) => `£${((p || 0) / 100).toFixed(2)}`;
const when = (v?: string | null) => (v ? new Date(v).toLocaleString('en-GB', { dateStyle: 'medium', timeStyle: 'short' }) : '-');
interface Expense { id: string; created_at: string; full_name: string; engagement: string; public_reference: string; category: string; amount_pence: number; receipt_reference?: string; decision_note?: string; reimbursement_reference?: string; status: string }
const messageOf = (e: unknown, fallback: string) => (e instanceof Error && e.message ? e.message : fallback);
const STATUSES = ['submitted', 'approved', 'reimbursed', 'rejected'];

/** Chauffeur expense claims: approve or reject, then mark reimbursed with the payment reference once they have been paid back. */
export default function ExpensesPage() {
  const [status, setStatus] = useState('submitted');
  const [rows, setRows] = useState<Expense[]>([]);
  const [msg, setMsg] = useState('');
  const [note, setNote] = useState<Record<string, string>>({});
  const tick = useLiveTick();
  const load = useCallback(async () => {
    try { setRows((await dispatchRequest('GET', `/admin/expenses?status=${status}`)) as Expense[]); } catch (e) { setMsg(messageOf(e, 'Could not load expenses.')); }
  }, [status]);
  useEffect(() => { load(); }, [load, tick]);

  const decide = async (id: string, decision: string, extra: Record<string, string> = {}) => {
    setMsg('');
    try {
      await dispatchRequest('POST', `/admin/expenses/${id}/decision`, { decision, ...extra });
      setMsg(decision === 'rejected' ? 'Rejected.' : decision === 'approved' ? 'Approved.' : 'Marked reimbursed.');
      await load();
    } catch (e) { setMsg(messageOf(e, 'Failed.')); }
  };

  return (
    <div>
      <h1 style={{ fontFamily: 'Taviraj, serif', fontSize: '1.8rem', color: '#D7B65D', margin: '0 0 6px' }}>Chauffeur expenses</h1>
      <p style={{ color: '#9CA3AF', marginTop: 0 }}>Parking, tolls and similar costs claimed by chauffeurs, including freelancers. Approve, then mark reimbursed once you have paid them back.</p>
      <div style={{ display: 'flex', gap: 8, margin: '12px 0' }}>
        {STATUSES.map((s) => <button key={s} style={s === status ? gold : btn} onClick={() => setStatus(s)}>{s}</button>)}
      </div>
      {msg && <div style={{ ...panel, marginBottom: 12, color: '#F3F4F6' }}>{msg}</div>}
      <div style={{ ...panel, overflowX: 'auto' }}>
        {rows.length === 0 ? <span style={{ color: '#9CA3AF' }}>No {status} expenses.</span> : (
          <table style={{ width: '100%', borderCollapse: 'collapse', color: '#F3F4F6', fontSize: '0.88rem' }}>
            <thead><tr style={{ textAlign: 'left', color: '#9CA3AF' }}><th>Claimed</th><th>Chauffeur</th><th>Booking</th><th>Type</th><th>Amount</th><th>Receipt</th><th>Action</th></tr></thead>
            <tbody>
              {rows.map((e) => (
                <tr key={e.id} style={{ borderTop: '1px solid #28313E' }}>
                  <td>{when(e.created_at)}</td>
                  <td>{e.full_name}{e.engagement === 'supplier' ? ' (freelance)' : ''}</td>
                  <td>{e.public_reference}</td>
                  <td>{String(e.category).replace(/_/g, ' ')}</td>
                  <td>{gbp(e.amount_pence)}</td>
                  <td>{e.receipt_reference || '-'}{e.decision_note ? ` · ${e.decision_note}` : ''}{e.reimbursement_reference ? ` · paid ref ${e.reimbursement_reference}` : ''}</td>
                  <td style={{ whiteSpace: 'nowrap' }}>
                    {e.status === 'submitted' && (
                      <span style={{ display: 'inline-flex', gap: 6, flexWrap: 'wrap', padding: '6px 0' }}>
                        <button style={gold} onClick={() => decide(e.id, 'approved')}>Approve</button>
                        <input style={{ ...inp, width: 150 }} placeholder="Reason to reject" value={note[e.id] || ''} onChange={(ev) => setNote({ ...note, [e.id]: ev.target.value })} />
                        <button style={btn} onClick={() => decide(e.id, 'rejected', { note: note[e.id] || '' })}>Reject</button>
                      </span>
                    )}
                    {e.status === 'approved' && (
                      <span style={{ display: 'inline-flex', gap: 6, padding: '6px 0' }}>
                        <input style={{ ...inp, width: 150 }} placeholder="Payment reference" value={note[e.id] || ''} onChange={(ev) => setNote({ ...note, [e.id]: ev.target.value })} />
                        <button style={gold} onClick={() => decide(e.id, 'reimbursed', { reference: note[e.id] || '' })}>Mark reimbursed</button>
                      </span>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </div>
    </div>
  );
}
