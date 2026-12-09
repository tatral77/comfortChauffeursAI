'use client';

import React, { useEffect, useRef, useState } from 'react';
import { track } from '@/lib/analytics';

interface Turn { role: 'user' | 'assistant'; content: string }

const btn: React.CSSProperties = { background: 'transparent', border: '1px solid #4B5563', color: '#D7B65D', borderRadius: 16, padding: '6px 12px', fontSize: '0.85rem', cursor: 'pointer', textAlign: 'left' };
const SUGGESTIONS = ['Which cars do you have?', 'Price from Heathrow to central London?', 'Do you offer hourly hire?'];

/**
 * "Ask a question" inside the chat panel: free-text questions about the fleet, services and prices, answered by the site
 * assistant (which reads real fleet and price data). It cannot book; it points to the booking chat and the office.
 */
export function AskAssistant({ onBack }: { onBack: () => void }) {
  const [turns, setTurns] = useState<Turn[]>([{ role: 'assistant', content: 'Hello, ask me about our cars, services or journey prices. I can give a price estimate if you tell me the car, pickup and drop-off.' }]);
  const [text, setText] = useState('');
  const [busy, setBusy] = useState(false);
  const log = useRef<HTMLDivElement>(null);

  useEffect(() => { log.current?.scrollTo({ top: log.current.scrollHeight }); }, [turns, busy]);

  async function send(q: string) {
    const content = q.trim();
    if (!content || busy) return;
    const next: Turn[] = [...turns, { role: 'user', content }];
    setTurns(next); setText(''); setBusy(true);
    track('assistant-question');
    try {
      const res = await fetch('/api/proxy/assistant/ask', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ messages: next.slice(1) }) });
      if (res.status === 429) throw new Error('rate');
      const data = await res.json();
      setTurns([...next, { role: 'assistant', content: data.reply || 'Sorry, I could not answer that. Please call us or use the booking chat.' }]);
    } catch {
      setTurns([...next, { role: 'assistant', content: 'Sorry, I cannot answer right now. Please try again in a minute, or call us.' }]);
    } finally { setBusy(false); }
  }

  return (
    <>
      <div ref={log} role="log" aria-live="polite" style={{ flex: 1, overflowY: 'auto', padding: 12, display: 'grid', gap: 8, alignContent: 'start' }}>
        {turns.map((m, i) => (
          <div key={i} style={{ justifySelf: m.role === 'user' ? 'end' : 'start', maxWidth: '88%', background: m.role === 'user' ? 'rgba(215,182,93,0.18)' : '#1F2937', borderRadius: 8, padding: '8px 10px', whiteSpace: 'pre-wrap', overflowWrap: 'anywhere' }}>{m.content}</div>
        ))}
        {busy && <div style={{ color: '#9CA3AF' }}>Thinking...</div>}
        <div style={{ color: '#6B7280', fontSize: '0.75rem' }}>Answers are automatic and prices are estimates, not a booking.</div>
      </div>
      <div style={{ padding: 12, borderTop: '1px solid #28313E', display: 'grid', gap: 8 }}>
        {turns.length === 1 && <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6 }}>{SUGGESTIONS.map((s) => <button key={s} type="button" style={btn} onClick={() => send(s)}>{s}</button>)}</div>}
        <form onSubmit={(e) => { e.preventDefault(); send(text); }} style={{ display: 'flex', gap: 8 }}>
          <input aria-label="Your question" value={text} onChange={(e) => setText(e.target.value)} maxLength={500} placeholder="Type your question..." style={{ flex: 1, minWidth: 0, padding: '10px 12px', background: '#0F1318', border: '1px solid #374151', borderRadius: 4, color: '#FFF', fontSize: 16 }} />
          <button type="submit" disabled={busy || !text.trim()} style={{ background: '#D7B65D', color: '#0A0D12', border: 'none', borderRadius: 4, padding: '0 14px', fontWeight: 700, cursor: busy ? 'not-allowed' : 'pointer', opacity: busy || !text.trim() ? 0.6 : 1 }}>Send</button>
        </form>
        <button type="button" style={{ ...btn, justifySelf: 'start' }} onClick={onBack}>Back to booking</button>
      </div>
    </>
  );
}
