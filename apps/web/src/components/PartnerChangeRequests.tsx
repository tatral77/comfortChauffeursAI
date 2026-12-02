'use client';

import React, { useCallback, useEffect, useState } from 'react';
import { FileText, Lock, Paperclip, Send, X } from 'lucide-react';
import { DOCUMENT_ACCEPT, getMyChangeRequests, submitPartnerChange, uploadComplianceDocument, withdrawChangeRequest } from '@/lib/api';
import { useDialogs } from '@/components/DialogProvider';
import { LoadingState } from '@/components/LoadingState';

const dmy = (v: unknown) => (v ? new Date(String(v)).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric' }) : '-');
const tone = (s: string) => (s === 'approved' ? 'good' : s === 'rejected' ? 'bad' : s === 'pending' ? 'warn' : 'neutral');
const show = (v: unknown) => (v === null || v === undefined || v === '' ? 'not set' : String(v));

/**
 * "My details" for an approved partner. The details are read-only: to change one the partner picks it, gives the new
 * value and the reason, and attaches proof. Our team reviews it and the change is made only when approved.
 */
export default function PartnerChangeRequests() {
  const dlg = useDialogs();
  const [data, setData] = useState<any | null>(null);
  const [error, setError] = useState('');
  const [open, setOpen] = useState(false);
  const [picked, setPicked] = useState<Record<string, string>>({});
  const [reason, setReason] = useState('');
  const [files, setFiles] = useState<File[]>([]);
  const [busy, setBusy] = useState(false);

  const load = useCallback(async () => {
    try {
      setData(await getMyChangeRequests());
      setError('');
    } catch (e: any) {
      setError(e?.message || 'Could not load your details.');
    }
  }, []);
  useEffect(() => { load(); }, [load]);

  if (error) return <div role="alert" className="pm-error">{error}</div>;
  if (!data) return <LoadingState message="Loading your details..." />;

  const waiting = data.requests.find((r: any) => r.status === 'pending');
  const toggle = (key: string, on: boolean) => setPicked((p) => {
    const next = { ...p };
    if (on) next[key] = data.details[key] ?? '';
    else delete next[key];
    return next;
  });
  const changedKeys = Object.keys(picked).filter((k) => String(picked[k] ?? '').trim() !== String(data.details[k] ?? '').trim());

  const reset = () => { setOpen(false); setPicked({}); setReason(''); setFiles([]); };

  const send = async () => {
    if (!changedKeys.length) return dlg.notify('Choose a detail and type its new value.', 'error');
    if (reason.trim().length < 10) return dlg.notify('Tell us why it is changing (at least 10 characters).', 'error');
    if (!files.length) return dlg.notify('Attach at least one proof document.', 'error');
    setBusy(true);
    try {
      const ids: string[] = [];
      for (const f of files) {
        const up: any = await uploadComplianceDocument({ file: f, documentType: 'change_proof', documentName: f.name.slice(0, 150) });
        ids.push(up.id);
      }
      const changes: Record<string, string> = {};
      for (const k of changedKeys) changes[k] = picked[k];
      await submitPartnerChange({ changes, reason: reason.trim(), documentIds: ids });
      dlg.notify('Sent. Our team will check your proof and tell you the result.', 'success');
      reset();
      await load();
    } catch (e: any) {
      dlg.notify(e?.message || 'Could not send the request.', 'error');
    } finally {
      setBusy(false);
    }
  };

  const withdraw = async (id: string) => {
    if (!(await dlg.confirm({ title: 'Withdraw this request', message: 'Our team will stop reviewing it. You can send a new one afterwards.', confirmLabel: 'Withdraw', danger: true }))) return;
    try {
      await withdrawChangeRequest(id);
      await load();
    } catch (e: any) {
      dlg.notify(e?.message || 'Could not withdraw the request.', 'error');
    }
  };

  return (
    <div className="pm-wrap">
      <header className="pm-head">
        <div>
          <h1>My details</h1>
          <div className="pm-sub">Your details were approved by Comfort Chauffeurs, so they are locked. To change one, send a request with proof.</div>
        </div>
        {!open && <button type="button" className="btn btn-primary pm-btn" disabled={!!waiting || data.status !== 'active'} onClick={() => setOpen(true)} title={waiting ? 'You already have a request waiting' : undefined}><Send size={16} aria-hidden="true" /> Request a change</button>}
      </header>

      {waiting && <div role="status" className="pm-banner">A change request sent on {dmy(waiting.created_at)} is waiting for review. You can send another once it has been decided.</div>}

      <section className="pm-card">
        <h2><Lock size={16} aria-hidden="true" /> Details on your account</h2>
        <dl className="pm-details">
          {data.fields.map((f: any) => (
            <div key={f.key}>
              <dt>{f.label}</dt>
              <dd>{show(data.details[f.key])}</dd>
            </div>
          ))}
        </dl>
      </section>

      {open && (
        <section className="pm-card" aria-label="Request a change">
          <div className="pm-card-head">
            <h2>Request a change</h2>
            <button type="button" className="icon-btn" aria-label="Cancel" onClick={reset}><X size={18} aria-hidden="true" /></button>
          </div>
          <p className="pm-sub">Tick what is changing and type the new value.</p>
          <div className="pm-change-list">
            {data.fields.map((f: any) => {
              const on = f.key in picked;
              return (
                <div key={f.key} className={`pm-change-row${on ? ' is-on' : ''}`}>
                  <label className="pm-check">
                    <input type="checkbox" checked={on} onChange={(e) => toggle(f.key, e.target.checked)} />
                    <span>{f.label}</span>
                    <span className="pm-sub">now: {show(data.details[f.key])}</span>
                  </label>
                  {on && (
                    <input
                      className="pm-change-input"
                      type={f.date ? 'date' : f.key === 'contactEmail' ? 'email' : 'text'}
                      aria-label={`New ${f.label}`}
                      maxLength={f.max || undefined}
                      value={picked[f.key] ?? ''}
                      onChange={(e) => setPicked((p) => ({ ...p, [f.key]: e.target.value }))}
                    />
                  )}
                </div>
              );
            })}
          </div>

          <label className="pm-field pm-field-wide">
            <span>Why is it changing?</span>
            <textarea rows={3} maxLength={1000} value={reason} onChange={(e) => setReason(e.target.value)} placeholder="For example: I moved house in May and the new address is on the attached bill." />
          </label>

          <div className="pm-field pm-field-wide">
            <span>Proof (PDF, JPEG or PNG, up to 10 MB each)</span>
            <input type="file" accept={DOCUMENT_ACCEPT} multiple aria-label="Attach proof documents" onChange={(e) => setFiles((prev) => [...prev, ...Array.from(e.target.files || [])].slice(0, 5))} />
            {files.length > 0 && (
              <ul className="pm-files">
                {files.map((f, i) => (
                  <li key={`${f.name}-${i}`}><Paperclip size={14} aria-hidden="true" /> {f.name}
                    <button type="button" className="icon-btn" aria-label={`Remove ${f.name}`} onClick={() => setFiles((prev) => prev.filter((_, j) => j !== i))}><X size={14} aria-hidden="true" /></button>
                  </li>
                ))}
              </ul>
            )}
            <span className="pm-sub">A licence, certificate, utility bill or official letter that shows the new details.</span>
          </div>

          <div className="pm-actions">
            <button type="button" className="btn btn-outline pm-btn" onClick={reset} disabled={busy}>Cancel</button>
            <button type="button" className="btn btn-primary pm-btn" onClick={send} disabled={busy}>{busy ? 'Sending...' : 'Send for review'}</button>
          </div>
        </section>
      )}

      <section className="pm-card">
        <h2>Your requests</h2>
        {data.requests.length === 0 ? <p className="pm-empty">You have not asked for any changes.</p> : (
          <ul className="pm-requests">
            {data.requests.map((r: any) => (
              <li key={r.id}>
                <div className="pm-card-head">
                  <strong>{dmy(r.created_at)}</strong>
                  <span className={`pm-chip pm-${tone(r.status)}`}>{r.status}</span>
                </div>
                <ul className="pm-diff">
                  {Object.values(r.changes).map((c: any) => <li key={c.label}><strong>{c.label}:</strong> {show(c.from)} <span aria-hidden="true">→</span><span className="pm-sr"> changed to </span> {show(c.to)}</li>)}
                </ul>
                <div className="pm-sub">{r.reason}</div>
                {r.documents.length > 0 && <div className="pm-sub"><FileText size={13} aria-hidden="true" /> {r.documents.map((d: any) => d.document_name).join(', ')}</div>}
                {r.review_note && <div className={r.status === 'rejected' ? 'pm-warn-text' : 'pm-sub'}>Our team: {r.review_note}</div>}
                {r.status === 'pending' && <button type="button" className="btn btn-outline pm-btn" onClick={() => withdraw(r.id)}>Withdraw</button>}
              </li>
            ))}
          </ul>
        )}
      </section>
    </div>
  );
}
