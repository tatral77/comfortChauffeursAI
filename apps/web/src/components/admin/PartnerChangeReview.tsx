'use client';

import React from 'react';
import { Check, Download, X } from 'lucide-react';
import { decidePartnerChange, getDocumentDownloadUrl } from '@/lib/api';
import { useDialogs } from '@/components/DialogProvider';

const dmy = (v: unknown) => (v ? new Date(String(v)).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric' }) : '-');
const tone = (s: string) => (s === 'approved' ? 'good' : s === 'rejected' ? 'bad' : s === 'pending' ? 'warn' : 'neutral');
const show = (v: unknown) => (v === null || v === undefined || v === '' ? 'not set' : String(v));

/** A partner's change requests with their proof: staff open the proof, then approve (details change) or reject (with a reason). */
export default function PartnerChangeReview({ requests, onChanged }: { requests: any[]; onChanged: () => void }) {
  const dlg = useDialogs();
  if (!requests.length) return null;

  const view = async (docId: string) => {
    try {
      const r: any = await getDocumentDownloadUrl(docId);
      window.open(r.downloadUrl, '_blank', 'noopener');
    } catch (e: any) {
      dlg.notify(e?.message || 'Could not open the document.', 'error');
    }
  };

  const decide = async (r: any, action: 'approve' | 'reject') => {
    let note: string | undefined;
    if (action === 'approve') {
      if (!(await dlg.confirm({ title: 'Approve this change', message: 'The partner\'s details are updated now and they are told by notice and email. Only approve once you have opened the proof.', confirmLabel: 'Approve and update' }))) return;
    } else {
      const reason = await dlg.prompt({ title: 'Reject this change', message: 'The partner sees this reason by notice and email.', inputLabel: 'Reason', required: true, minLength: 5, confirmLabel: 'Reject' });
      if (reason === null) return;
      note = reason;
    }
    try {
      await decidePartnerChange(r.id, action, note);
      dlg.notify(action === 'approve' ? 'Change approved and applied.' : 'Change rejected.', 'success');
      onChanged();
    } catch (e: any) {
      dlg.notify(e?.message || 'Could not record the decision.', 'error');
    }
  };

  return (
    <section className="pm-card" aria-label="Change requests">
      <h2>Change requests</h2>
      <ul className="pm-requests">
        {requests.map((r) => (
          <li key={r.id}>
            <div className="pm-card-head">
              <strong>{dmy(r.created_at)} · {r.requested_by_name || 'Partner'}</strong>
              <span className={`pm-chip pm-${tone(r.status)}`}>{r.status}</span>
            </div>
            <ul className="pm-diff">
              {Object.values(r.changes).map((c: any) => <li key={c.label}><strong>{c.label}:</strong> {show(c.from)} <span aria-hidden="true">→</span><span className="pm-sr"> changed to </span> <strong>{show(c.to)}</strong></li>)}
            </ul>
            <div className="pm-sub">Reason: {r.reason}</div>
            <div className="pm-proofs">
              {r.documents.map((d: any) => (
                <button key={d.id} type="button" className="btn btn-outline pm-btn" onClick={() => view(d.id)}><Download size={14} aria-hidden="true" /> {d.document_name}</button>
              ))}
            </div>
            {r.status !== 'pending' && r.review_note && <div className="pm-sub">Decision note: {r.review_note}{r.reviewed_by_name ? ` (${r.reviewed_by_name}, ${dmy(r.reviewed_at)})` : ''}</div>}
            {r.status === 'pending' && (
              <div className="pm-actions">
                <button type="button" className="btn btn-primary pm-btn" onClick={() => decide(r, 'approve')}><Check size={16} aria-hidden="true" /> Approve</button>
                <button type="button" className="btn btn-outline pm-btn pm-danger" onClick={() => decide(r, 'reject')}><X size={16} aria-hidden="true" /> Reject</button>
              </div>
            )}
          </li>
        ))}
      </ul>
    </section>
  );
}
