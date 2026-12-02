'use client';

import React from 'react';

export interface TimelineItem { at: string; kind: string; label: string; detail: string | null; actor: string | null }

const DONE = new Set(['completed']);
const WARN = new Set(['declined', 'released', 'no_show', 'incident']);

const when = (iso: string) => new Date(iso).toLocaleString('en-GB', { timeZone: 'Europe/London', day: '2-digit', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit', second: '2-digit' });

/** What happened to the job and when: the request, each assignment, the chauffeur's acknowledgement and every status they set. */
export default function StatusTimeline({ items }: { items: TimelineItem[] }) {
  return (
    <div style={{ backgroundColor: 'var(--color-surface)', border: '1px solid var(--color-border)', padding: '28px', marginBottom: 24 }}>
      <h2 style={{ fontFamily: 'var(--font-serif)', fontSize: '1.3rem', color: '#FFF', margin: '0 0 16px' }}>Status timeline</h2>
      {items.length <= 1 ? (
        <p style={{ color: 'var(--color-text-muted)', margin: 0, fontSize: '0.9rem' }}>No chauffeur activity yet. Assignment, acknowledgement and trip statuses will appear here with their times.</p>
      ) : (
        <ol style={{ listStyle: 'none', margin: 0, padding: 0 }}>
          {items.map((it, i) => {
            const colour = DONE.has(it.kind) ? '#4ADE80' : WARN.has(it.kind) ? '#FBBF24' : 'var(--color-gold)';
            const last = i === items.length - 1;
            return (
              <li key={`${it.at}-${i}`} style={{ display: 'grid', gridTemplateColumns: '18px 1fr', columnGap: 14 }}>
                <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center' }}>
                  <span aria-hidden style={{ width: 12, height: 12, borderRadius: '50%', background: colour, marginTop: 4, flexShrink: 0 }} />
                  {!last && <span aria-hidden style={{ width: 2, flex: 1, background: 'var(--color-border)', minHeight: 24 }} />}
                </div>
                <div style={{ paddingBottom: last ? 0 : 16 }}>
                  <div style={{ color: '#FFF', fontWeight: 600, fontSize: '0.95rem' }}>{it.label}</div>
                  <div style={{ color: '#9AA4B2', fontSize: '0.8rem' }}>
                    <time dateTime={it.at}>{when(it.at)}</time>
                    {it.actor ? ` · ${it.actor}` : ''}
                  </div>
                  {it.detail && <div style={{ color: '#CBD5E1', fontSize: '0.85rem', marginTop: 2 }}>{it.detail}</div>}
                </div>
              </li>
            );
          })}
        </ol>
      )}
    </div>
  );
}
