'use client';

import React, { useEffect, useRef, useState } from 'react';

interface Suggestion { placeId: string; description: string }

function newSession(): string {
  try {
    return crypto.randomUUID();
  } catch {
    return `s${Date.now()}${Math.random().toString(36).slice(2, 10)}`;
  }
}

/**
 * A text box that suggests UK addresses and places as the customer types (Google Places, through our own server so the key
 * stays private). It always works as a plain text box: if suggestions are unavailable the customer just types the address.
 */
export default function AddressInput({ id, value, onChange, placeholder, className, style, required, dropUp }: {
  id: string;
  value: string;
  /** placeId is set when a suggestion was picked and cleared again when the customer edits the text. */
  onChange: (text: string, placeId?: string) => void;
  placeholder?: string;
  className?: string;
  style?: React.CSSProperties;
  required?: boolean;
  dropUp?: boolean;
}) {
  const [items, setItems] = useState<Suggestion[]>([]);
  const [open, setOpen] = useState(false);
  const [active, setActive] = useState(-1);
  const session = useRef(newSession());
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const picked = useRef<string | null>(null);
  const wrap = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (timer.current) clearTimeout(timer.current);
    if (picked.current === value) return; // the text came from choosing a suggestion; do not search again
    const q = value.trim();
    if (q.length < 3) { setItems([]); return; }
    let cancelled = false;
    timer.current = setTimeout(async () => {
      try {
        const res = await fetch(`/api/proxy/api/v1/places/autocomplete?q=${encodeURIComponent(q)}&session=${session.current}`);
        if (!res.ok) { if (!cancelled) setItems([]); return; }
        const data = await res.json();
        if (!cancelled) { setItems(data.suggestions || []); setActive(-1); }
      } catch {
        if (!cancelled) setItems([]);
      }
    }, 300);
    return () => { cancelled = true; if (timer.current) clearTimeout(timer.current); };
  }, [value]);

  useEffect(() => {
    const close = (e: MouseEvent) => { if (wrap.current && !wrap.current.contains(e.target as Node)) setOpen(false); };
    document.addEventListener('mousedown', close);
    return () => document.removeEventListener('mousedown', close);
  }, []);

  const choose = (s: Suggestion) => {
    picked.current = s.description;
    onChange(s.description, s.placeId);
    setItems([]);
    setOpen(false);
    session.current = newSession(); // a new search session starts after each pick
  };

  const onKeyDown = (e: React.KeyboardEvent) => {
    if (!open || items.length === 0) return;
    if (e.key === 'ArrowDown') { e.preventDefault(); setActive((a) => (a + 1) % items.length); }
    else if (e.key === 'ArrowUp') { e.preventDefault(); setActive((a) => (a <= 0 ? items.length - 1 : a - 1)); }
    else if (e.key === 'Enter' && active >= 0) { e.preventDefault(); choose(items[active]); }
    else if (e.key === 'Escape') setOpen(false);
  };

  const showList = open && items.length > 0;
  return (
    <div ref={wrap} style={{ position: 'relative' }}>
      <input
        id={id}
        type="text"
        className={className}
        style={style}
        required={required}
        autoComplete="off"
        placeholder={placeholder}
        value={value}
        role="combobox"
        aria-expanded={showList}
        aria-controls={`${id}-list`}
        aria-autocomplete="list"
        onChange={(e) => { picked.current = null; setOpen(true); onChange(e.target.value, undefined); }}
        onFocus={() => setOpen(true)}
        onKeyDown={onKeyDown}
      />
      {showList && (
        <ul
          id={`${id}-list`}
          role="listbox"
          style={{ position: 'absolute', zIndex: 50, left: 0, right: 0, ...(dropUp ? { bottom: '100%' } : { top: '100%' }), margin: 0, padding: 0, listStyle: 'none', background: '#141A1F', border: '1px solid var(--color-gold-border, #5b4d24)', maxHeight: 260, overflowY: 'auto', boxShadow: '0 12px 28px rgba(0,0,0,0.5)' }}
        >
          {items.map((s, i) => (
            <li
              key={s.placeId}
              role="option"
              aria-selected={i === active}
              onMouseDown={(e) => { e.preventDefault(); choose(s); }}
              onMouseEnter={() => setActive(i)}
              style={{ padding: '10px 14px', cursor: 'pointer', color: '#FFF', fontSize: '0.92rem', background: i === active ? 'rgba(215,182,93,0.15)' : 'transparent', borderBottom: '1px solid rgba(255,255,255,0.05)' }}
            >
              {s.description}
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
