'use client';

import React, { useCallback, useEffect, useRef, useState } from 'react';
import { dispatchRequest } from '@/lib/api';

interface Conversation {
  yourRole: 'customer' | 'chauffeur' | 'staff';
  participants: { customer: string | null; chauffeur: string | null; dispatch: string };
  canSend: boolean;
  closedReason: string | null;
  dispatchPhone?: string;
  messages: Array<{ id: string; from: 'customer' | 'chauffeur' | 'dispatch'; name: string; mine: boolean; text: string; at: string }>;
}

const QUICK_REPLIES = ["I'm on my way", "I'm outside", 'Running 5 minutes late', 'I have arrived at the pickup point'];
const stamp = (iso: string) => new Date(iso).toLocaleString('en-GB', { timeZone: 'Europe/London', day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' });
const colour = { customer: '#38BDF8', chauffeur: '#D7B65D', dispatch: '#A78BFA' } as const;

/**
 * The journey conversation between the customer, the assigned chauffeur and the office, on the web.
 * It uses the same messages as the phone app, refreshes every 5 seconds while open and marks messages read when it shows new ones.
 */
export function JobChat({ jobId }: { jobId: string }) {
  const base = `/conversations/jobs/${jobId}`;
  const [c, setC] = useState<Conversation | null>(null);
  const [unavailable, setUnavailable] = useState('');
  const [text, setText] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const box = useRef<HTMLDivElement>(null);
  const seen = useRef(0);

  const load = useCallback(async () => {
    try {
      const r = (await dispatchRequest('GET', base)) as Conversation;
      setC(r);
      setUnavailable('');
      if (r.messages.length !== seen.current) {
        seen.current = r.messages.length;
        dispatchRequest('POST', `${base}/read`).catch(() => undefined);
        setTimeout(() => box.current?.scrollTo({ top: box.current.scrollHeight, behavior: 'smooth' }), 80);
      }
    } catch (e) {
      const m = e instanceof Error ? e.message : '';
      setUnavailable(/confirmed/i.test(m) ? 'Chat opens once the chauffeur has confirmed the journey.' : /assigned/i.test(m) ? 'Chat opens once a chauffeur has been assigned to this journey.' : 'This chat is not available.');
    }
  }, [base]);

  useEffect(() => {
    load();
    const t = setInterval(load, 5000);
    return () => clearInterval(t);
  }, [load]);

  async function send(message: string) {
    const body = message.trim();
    if (!body || busy) return;
    setBusy(true);
    setError('');
    try {
      await dispatchRequest('POST', base, { message: body });
      setText('');
      await load();
    } catch (e) {
      setError(e instanceof Error && e.message ? e.message : 'Could not send. Try again.');
    } finally {
      setBusy(false);
    }
  }

  if (unavailable) return <div style={{ color: '#9CA3AF' }}>{unavailable}</div>;
  if (!c) return <div style={{ color: '#9CA3AF' }}>Loading the conversation...</div>;

  return (
    <section aria-label="Journey chat" style={{ display: 'grid', gap: '10px' }}>
      <div style={{ color: '#9CA3AF', fontSize: '0.8rem' }}>
        Between {[c.participants.customer, c.participants.chauffeur, c.participants.dispatch].filter(Boolean).join(', ')}.
      </div>
      <div ref={box} role="log" aria-live="polite" style={{ maxHeight: '320px', overflowY: 'auto', display: 'grid', gap: '8px', padding: '10px', background: '#0F1318', border: '1px solid #28313E', borderRadius: '8px' }}>
        {c.messages.length === 0 && <div style={{ color: '#9CA3AF' }}>No messages yet.</div>}
        {c.messages.map((m) => (
          <div key={m.id} style={{ justifySelf: m.mine ? 'end' : 'start', maxWidth: '85%', background: m.mine ? 'rgba(215,182,93,0.15)' : '#1F2937', borderRadius: '8px', padding: '8px 10px' }}>
            <div style={{ fontSize: '0.72rem', color: colour[m.from] }}>{m.mine ? 'You' : m.name} &middot; {stamp(m.at)}</div>
            <div style={{ color: '#F3F4F6', whiteSpace: 'pre-wrap', overflowWrap: 'anywhere' }}>{m.text}</div>
          </div>
        ))}
      </div>
      {c.yourRole === 'chauffeur' && c.canSend && (
        <div style={{ display: 'flex', gap: '6px', flexWrap: 'wrap' }}>
          {QUICK_REPLIES.map((q) => (
            <button key={q} type="button" disabled={busy} onClick={() => send(q)} style={{ background: 'transparent', border: '1px solid #4B5563', color: '#D7B65D', borderRadius: '14px', padding: '4px 10px', fontSize: '0.78rem', cursor: 'pointer' }}>{q}</button>
          ))}
        </div>
      )}
      {error && <div role="alert" style={{ color: '#FCA5A5' }}>{error}</div>}
      {c.canSend ? (
        <form onSubmit={(e) => { e.preventDefault(); send(text); }} style={{ display: 'flex', gap: '8px' }}>
          <label htmlFor={`chat-${jobId}`} style={{ position: 'absolute', left: '-9999px' }}>Message</label>
          <input id={`chat-${jobId}`} value={text} onChange={(e) => setText(e.target.value)} maxLength={1000} placeholder="Write a message" style={{ flex: 1, padding: '10px 12px', background: '#0F1318', border: '1px solid #374151', borderRadius: '4px', color: '#FFF' }} />
          <button type="submit" disabled={busy || !text.trim()} style={{ padding: '10px 18px', background: '#D7B65D', color: '#0A0D12', border: 'none', borderRadius: '4px', fontWeight: 700, cursor: busy ? 'not-allowed' : 'pointer' }}>{busy ? 'Sending...' : 'Send'}</button>
        </form>
      ) : (
        <div style={{ color: '#FBBF24' }}>{c.closedReason || 'Messages cannot be sent right now.'}</div>
      )}
      {c.yourRole !== 'staff' && c.dispatchPhone && <div style={{ color: '#9CA3AF', fontSize: '0.8rem' }}>Urgent? Call dispatch on {c.dispatchPhone}.</div>}
    </section>
  );
}

/** A button that opens the journey chat only when wanted, so nothing polls in the background while it is closed. */
export function JobChatToggle({ jobId, label = 'Journey chat' }: { jobId: string; label?: string }) {
  const [open, setOpen] = useState(false);
  return (
    <div style={{ display: 'grid', gap: '10px', marginTop: '10px' }}>
      <button type="button" aria-expanded={open} onClick={() => setOpen(!open)} style={{ justifySelf: 'start', padding: '8px 14px', background: 'transparent', color: '#D7B65D', border: '1px solid #374151', borderRadius: '4px', cursor: 'pointer' }}>
        {open ? `Hide ${label.toLowerCase()}` : label}
      </button>
      {open && <JobChat jobId={jobId} />}
    </div>
  );
}
