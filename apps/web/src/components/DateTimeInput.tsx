'use client';

import React, { useEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { ChevronLeft, ChevronRight } from 'lucide-react';

/**
 * A date and time picker with an OK button, used instead of the browser's own picker (which has no way to confirm and close).
 * It is a drop-in for <input type="datetime-local">: the value is "YYYY-MM-DDTHH:mm" in local time, and onChange gets an
 * object shaped like an input event ({ target: { value } }), so existing handlers keep working. `min` greys out earlier times.
 * The text box is real (read-only), so `required` still blocks an empty form and screen readers read the chosen value.
 */
type Props = {
  id?: string;
  value?: string;
  min?: string;
  required?: boolean;
  disabled?: boolean;
  className?: string;
  style?: React.CSSProperties;
  placeholder?: string;
  'aria-label'?: string;
  onChange?: (e: { target: { value: string } }) => void;
};

const pad = (n: number) => String(n).padStart(2, '0');
const toLocal = (d: Date) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`;
const parse = (v?: string): Date | null => {
  const m = /^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2})/.exec(v || '');
  return m ? new Date(+m[1], +m[2] - 1, +m[3], +m[4], +m[5]) : null;
};
const sameDay = (a: Date, b: Date) => a.getFullYear() === b.getFullYear() && a.getMonth() === b.getMonth() && a.getDate() === b.getDate();
const MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
const DAYS = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'];
const show = (v?: string) => {
  const d = parse(v);
  return d ? d.toLocaleString('en-GB', { weekday: 'short', day: 'numeric', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit' }) : '';
};

export function DateTimeInput({ id, value, min, required, disabled, className, style, placeholder, onChange, ...rest }: Props) {
  const [open, setOpen] = useState(false);
  const current = parse(value);
  const minDate = parse(min);
  const [draft, setDraft] = useState<Date>(new Date());
  const [view, setView] = useState<Date>(new Date());
  const okRef = useRef<HTMLButtonElement>(null);

  const start = () => {
    const base = current || (() => {
      const n = new Date();
      n.setMinutes(Math.ceil((n.getMinutes() + 1) / 5) * 5, 0, 0);
      return minDate && n < minDate ? new Date(minDate) : n;
    })();
    setDraft(base);
    setView(new Date(base.getFullYear(), base.getMonth(), 1));
    setOpen(true);
  };

  useEffect(() => {
    if (!open) return;
    const t = setTimeout(() => okRef.current?.focus(), 0);
    const key = (e: KeyboardEvent) => { if (e.key === 'Escape') setOpen(false); };
    document.addEventListener('keydown', key);
    const prev = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    return () => { clearTimeout(t); document.removeEventListener('keydown', key); document.body.style.overflow = prev; };
  }, [open]);

  const cells = useMemo(() => {
    const first = new Date(view.getFullYear(), view.getMonth(), 1);
    const lead = (first.getDay() + 6) % 7; // Monday first
    const total = new Date(view.getFullYear(), view.getMonth() + 1, 0).getDate();
    return [...Array(lead).fill(null), ...Array.from({ length: total }, (_, i) => new Date(view.getFullYear(), view.getMonth(), i + 1))] as Array<Date | null>;
  }, [view]);

  const dayBlocked = (d: Date) => !!minDate && new Date(d.getFullYear(), d.getMonth(), d.getDate(), 23, 59) < minDate;
  const tooEarly = (h: number, m: number) => !!minDate && sameDay(draft, minDate) && (h < minDate.getHours() || (h === minDate.getHours() && m < minDate.getMinutes()));

  const pickDay = (d: Date) => {
    const next = new Date(d.getFullYear(), d.getMonth(), d.getDate(), draft.getHours(), draft.getMinutes());
    if (minDate && next < minDate) next.setHours(minDate.getHours(), Math.ceil(minDate.getMinutes() / 5) * 5);
    setDraft(next);
  };
  const setTime = (h: number, m: number) => setDraft(new Date(draft.getFullYear(), draft.getMonth(), draft.getDate(), h, m));
  const ok = () => {
    if (minDate && draft < minDate) return;
    onChange?.({ target: { value: toLocal(draft) } });
    setOpen(false);
  };

  const gold = '#D7B65D';
  const btn: React.CSSProperties = { background: 'transparent', border: '1px solid #374151', color: '#E5E7EB', borderRadius: 4, padding: '8px 10px', cursor: 'pointer', fontSize: 15 };
  const sel: React.CSSProperties = { background: '#0F1318', border: '1px solid #374151', color: '#FFF', borderRadius: 4, padding: '8px 10px', fontSize: 16 };
  const blocked = !!minDate && draft < minDate;

  return (
    <>
      <input
        id={id}
        type="text"
        readOnly
        required={required}
        disabled={disabled}
        className={className}
        style={{ cursor: disabled ? 'not-allowed' : 'pointer', ...style }}
        value={show(value)}
        placeholder={placeholder || 'Choose date and time'}
        role="combobox"
        aria-haspopup="dialog"
        aria-expanded={open}
        aria-controls={`${id || 'dti'}-dialog`}
        aria-label={rest['aria-label']}
        autoComplete="off"
        onClick={() => !disabled && start()}
        onKeyDown={(e) => { if (!disabled && (e.key === 'Enter' || e.key === ' ' || e.key === 'ArrowDown')) { e.preventDefault(); start(); } }}
      />
      {open && typeof document !== 'undefined' && createPortal(
        <div onMouseDown={(e) => { if (e.target === e.currentTarget) setOpen(false); }} style={{ position: 'fixed', inset: 0, zIndex: 200, background: 'rgba(0,0,0,0.6)', display: 'flex', alignItems: 'center', justifyContent: 'center', padding: 12 }}>
          <div id={`${id || 'dti'}-dialog`} role="dialog" aria-modal="true" aria-label="Choose date and time" style={{ width: 'min(340px, 100%)', maxHeight: '100%', overflowY: 'auto', background: '#12171D', border: '1px solid #28313E', borderRadius: 10, padding: 14, color: '#F3F4F6', boxShadow: '0 16px 48px rgba(0,0,0,0.6)', fontFamily: 'inherit' }}>
            <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: 8 }}>
              <button type="button" style={btn} aria-label="Previous month" onClick={() => setView(new Date(view.getFullYear(), view.getMonth() - 1, 1))}><ChevronLeft size={16} /></button>
              <strong style={{ color: gold }}>{MONTHS[view.getMonth()]} {view.getFullYear()}</strong>
              <button type="button" style={btn} aria-label="Next month" onClick={() => setView(new Date(view.getFullYear(), view.getMonth() + 1, 1))}><ChevronRight size={16} /></button>
            </div>
            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(7, 1fr)', gap: 2, textAlign: 'center', fontSize: 12, color: '#9CA3AF', marginBottom: 4 }}>
              {DAYS.map((d) => <div key={d}>{d}</div>)}
            </div>
            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(7, 1fr)', gap: 2 }}>
              {cells.map((d, i) => d ? (
                <button
                  key={i}
                  type="button"
                  disabled={dayBlocked(d)}
                  aria-label={d.toLocaleDateString('en-GB', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' })}
                  aria-pressed={sameDay(d, draft)}
                  onClick={() => pickDay(d)}
                  style={{ padding: '9px 0', borderRadius: 6, border: sameDay(d, new Date()) ? `1px solid ${gold}` : '1px solid transparent', background: sameDay(d, draft) ? gold : 'transparent', color: sameDay(d, draft) ? '#0A0D12' : dayBlocked(d) ? '#4B5563' : '#F3F4F6', fontWeight: sameDay(d, draft) ? 700 : 400, cursor: dayBlocked(d) ? 'not-allowed' : 'pointer', fontSize: 14 }}
                >{d.getDate()}</button>
              ) : <div key={i} />)}
            </div>
            <div style={{ display: 'flex', alignItems: 'center', gap: 8, marginTop: 12 }}>
              <label style={{ color: '#9CA3AF', fontSize: 13 }} htmlFor="dti-h">Time</label>
              <select id="dti-h" aria-label="Hour" style={sel} value={draft.getHours()} onChange={(e) => setTime(+e.target.value, draft.getMinutes())}>
                {Array.from({ length: 24 }, (_, h) => <option key={h} value={h} disabled={tooEarly(h, 59)}>{pad(h)}</option>)}
              </select>
              <span>:</span>
              <select aria-label="Minute" style={sel} value={draft.getMinutes() - (draft.getMinutes() % 5)} onChange={(e) => setTime(draft.getHours(), +e.target.value)}>
                {Array.from({ length: 12 }, (_, i) => i * 5).map((m) => <option key={m} value={m} disabled={tooEarly(draft.getHours(), m)}>{pad(m)}</option>)}
              </select>
            </div>
            <div style={{ marginTop: 10, fontSize: 13, color: '#9CA3AF' }}>{show(toLocal(draft))}</div>
            {blocked && <div role="alert" style={{ marginTop: 6, fontSize: 13, color: '#FCA5A5' }}>That time is too early. Please choose a later time.</div>}
            <div style={{ display: 'flex', gap: 8, marginTop: 12 }}>
              {!required && value ? <button type="button" style={btn} onClick={() => { onChange?.({ target: { value: '' } }); setOpen(false); }}>Clear</button> : null}
              <span style={{ flex: 1 }} />
              <button type="button" style={btn} onClick={() => setOpen(false)}>Cancel</button>
              <button type="button" ref={okRef} onClick={ok} disabled={blocked} style={{ background: gold, color: '#0A0D12', border: 'none', borderRadius: 4, padding: '8px 22px', fontWeight: 700, cursor: blocked ? 'not-allowed' : 'pointer', opacity: blocked ? 0.5 : 1, fontSize: 15 }}>OK</button>
            </div>
          </div>
        </div>,
        document.body
      )}
    </>
  );
}
