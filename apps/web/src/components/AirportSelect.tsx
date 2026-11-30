'use client';

import React, { useEffect, useMemo, useRef, useState } from 'react';

/** An airport point the customer chose: where they are met (arrivals) or dropped (departures). */
export interface AirportPick {
  pointId: string;
  airportCode: string;
  airportName: string;
  terminalName: string;
  pointName: string;
  address: string;
  placeId?: string | null;
}

interface Option extends AirportPick { search: string; label: string }

let cache: Promise<any[]> | null = null;
/** The airport list is the same for everyone, so it is fetched once per page load. */
function loadAirports(): Promise<any[]> {
  if (!cache) {
    cache = fetch('/api/proxy/api/v1/airports')
      .then((r) => (r.ok ? r.json() : []))
      .catch(() => []);
    cache.then((a) => { if (!a.length) cache = null; });
  }
  return cache;
}

const labelOf = (o: AirportPick) => `${o.airportCode} · ${o.airportName}${o.terminalName && o.terminalName !== 'Main terminal' ? ` · ${o.terminalName}` : ''}`;

/**
 * A searchable list of every UK airport and terminal. Type a code (LHR), a name (Heathrow), a city or a terminal (T5).
 * For a pickup it lists where passengers are met (arrivals); for a drop-off, where they are dropped (departures).
 */
export default function AirportSelect({ id, kind, value, onChange, placeholder, className, style }: {
  id: string;
  kind: 'arrival_pickup' | 'departure_dropoff';
  value: AirportPick | null;
  onChange: (pick: AirportPick | null) => void;
  placeholder?: string;
  className?: string;
  style?: React.CSSProperties;
}) {
  const [airports, setAirports] = useState<any[]>([]);
  const [text, setText] = useState('');
  const [open, setOpen] = useState(false);
  const [active, setActive] = useState(0);
  const [failed, setFailed] = useState(false);
  const wrap = useRef<HTMLDivElement>(null);

  useEffect(() => { loadAirports().then((a) => { setAirports(a); setFailed(a.length === 0); }); }, []);

  const options: Option[] = useMemo(() => {
    const out: Option[] = [];
    for (const a of airports) {
      for (const t of a.terminals || []) {
        for (const p of t.points || []) {
          if (p.kind !== kind) continue;
          const o: AirportPick = { pointId: p.id, airportCode: a.code, airportName: a.name, terminalName: t.name, pointName: p.name, address: p.address, placeId: p.placeId };
          out.push({ ...o, label: labelOf(o), search: `${a.code} ${a.name} ${a.city || ''} ${a.region} ${t.name} ${t.name.replace(/terminal\s*/i, 'T')} ${p.name}`.toLowerCase() });
        }
      }
    }
    return out;
  }, [airports, kind]);

  const shown = useMemo(() => {
    const words = text.trim().toLowerCase().split(/\s+/).filter(Boolean);
    if (!words.length) return options.slice(0, 60);
    // Every typed word must appear; an airport code that matches exactly comes first.
    const hits = options.filter((o) => words.every((w) => o.search.includes(w)));
    const q = words[0];
    return hits.sort((a, b) => Number(b.airportCode.toLowerCase() === q) - Number(a.airportCode.toLowerCase() === q)).slice(0, 60);
  }, [options, text]);

  useEffect(() => { setActive(0); }, [text, kind]);
  useEffect(() => {
    const close = (e: MouseEvent) => { if (wrap.current && !wrap.current.contains(e.target as Node)) { setOpen(false); setText(''); } };
    document.addEventListener('mousedown', close);
    return () => document.removeEventListener('mousedown', close);
  }, []);

  const choose = (o: Option) => {
    const { search: _s, label: _l, ...pick } = o;
    void _s; void _l;
    onChange(pick);
    setText('');
    setOpen(false);
  };

  const onKeyDown = (e: React.KeyboardEvent) => {
    if (e.key === 'ArrowDown') { e.preventDefault(); setOpen(true); setActive((a) => Math.min(a + 1, shown.length - 1)); }
    else if (e.key === 'ArrowUp') { e.preventDefault(); setActive((a) => Math.max(a - 1, 0)); }
    else if (e.key === 'Enter' && open && shown[active]) { e.preventDefault(); choose(shown[active]); }
    else if (e.key === 'Escape') { setOpen(false); setText(''); }
  };

  return (
    <div ref={wrap} style={{ position: 'relative' }}>
      <input
        id={id}
        type="text"
        className={className}
        style={style}
        autoComplete="off"
        role="combobox"
        aria-expanded={open}
        aria-controls={`${id}-list`}
        aria-autocomplete="list"
        placeholder={value ? labelOf(value) : (placeholder || 'Search airport, code or terminal, e.g. LHR or Gatwick')}
        value={open ? text : (value ? labelOf(value) : text)}
        onChange={(e) => { setText(e.target.value); setOpen(true); }}
        onFocus={() => setOpen(true)}
        onKeyDown={onKeyDown}
      />
      {value && !open && (
        <p style={{ margin: '6px 0 0', fontSize: '0.8rem', color: '#94A3B8' }}>
          {kind === 'arrival_pickup' ? 'Pickup: ' : 'Drop-off: '}{value.pointName}, {value.address}
        </p>
      )}
      {failed && <p style={{ margin: '6px 0 0', fontSize: '0.8rem', color: '#F87171' }}>The airport list could not be loaded. Please try again.</p>}
      {open && (
        <ul
          id={`${id}-list`}
          role="listbox"
          style={{ position: 'absolute', zIndex: 60, left: 0, right: 0, top: '100%', margin: 0, padding: 0, listStyle: 'none', background: '#141A1F', border: '1px solid var(--color-gold-border, #5b4d24)', maxHeight: 300, overflowY: 'auto', boxShadow: '0 12px 28px rgba(0,0,0,0.5)' }}
        >
          {shown.map((o, i) => (
            <li
              key={o.pointId}
              role="option"
              aria-selected={i === active}
              onMouseDown={(e) => { e.preventDefault(); choose(o); }}
              onMouseEnter={() => setActive(i)}
              style={{ padding: '10px 14px', cursor: 'pointer', color: '#FFF', fontSize: '0.92rem', background: i === active ? 'rgba(215,182,93,0.15)' : 'transparent', borderBottom: '1px solid rgba(255,255,255,0.05)' }}
            >
              <strong>{o.airportCode}</strong> · {o.airportName}
              <div style={{ color: '#9AA4B2', fontSize: '0.8rem' }}>{o.terminalName !== 'Main terminal' ? `${o.terminalName} · ` : ''}{o.pointName}</div>
            </li>
          ))}
          {shown.length === 0 && <li style={{ padding: '10px 14px', color: '#94A3B8', fontSize: '0.9rem' }}>{airports.length ? 'No airport matches. Try the airport name or its three-letter code.' : 'Loading airports…'}</li>}
        </ul>
      )}
    </div>
  );
}
