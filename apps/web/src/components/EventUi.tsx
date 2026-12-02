import React from 'react';

export const poundsFromPence = (p: number | string | null | undefined) =>
  p === null || p === undefined || p === '' ? '-' : `£${(Number(p) / 100).toLocaleString('en-GB', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;

export const fmtWhen = (s?: string | null) =>
  s ? new Date(s).toLocaleString('en-GB', { weekday: 'short', day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit', timeZone: 'Europe/London' }) : '-';

export const fmtDate = (s?: string | null) =>
  s ? new Date(s).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'Europe/London' }) : '-';

const TONES: Record<string, [string, string]> = {
  good: ['#E3F5EA', '#1F7A4A'], warn: ['#FFF3DA', '#9A6A0B'], bad: ['#FDECEA', '#B42318'], info: ['#EAF2FF', '#2F5FC0'], mute: ['#EEF0F3', '#52606D']
};

export const toneFor = (status: string) => {
  const s = (status || '').toLowerCase();
  if (['confirmed', 'accepted', 'approved', 'assigned', 'completed', 'paid'].includes(s)) return 'good';
  if (['cancelled', 'rejected', 'declined', 'unassigned', 'failed'].includes(s)) return 'bad';
  if (['requested', 'pending', 'quoted', 'issued', 'partially_cancelled', 'part_paid', 'draft', 'in_review', 'planned'].includes(s)) return 'warn';
  if (['superseded'].includes(s)) return 'mute';
  return 'info';
};

export const Pill: React.FC<{ text: string; tone?: string }> = ({ text, tone }) => {
  const [bg, fg] = TONES[tone || toneFor(text)] || TONES.info;
  return <span style={{ display: 'inline-block', padding: '2px 10px', borderRadius: 999, background: bg, color: fg, border: `1px solid ${fg}`, fontSize: '0.72rem', fontWeight: 700, letterSpacing: '0.06em', textTransform: 'uppercase', whiteSpace: 'nowrap' }}>{text.replace(/_/g, ' ')}</span>;
};

export const Panel: React.FC<{ title?: string; right?: React.ReactNode; children: React.ReactNode; accent?: boolean }> = ({ title, right, children, accent }) => (
  <section style={{ background: '#FFFFFF', border: '1px solid #E3DED0', borderLeft: accent ? '3px solid #9A7B1F' : '1px solid #E3DED0', padding: '20px 22px', marginBottom: 20, boxShadow: '0 1px 2px rgba(27,36,48,0.04), 0 8px 24px rgba(27,36,48,0.04)' }}>
    {(title || right) && (
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 12, flexWrap: 'wrap', marginBottom: 14 }}>
        {title && <h2 style={{ fontFamily: 'var(--font-serif)', fontSize: '1.2rem', margin: 0, color: '#1B2430' }}>{title}</h2>}
        {right}
      </div>
    )}
    {children}
  </section>
);

export const Notice: React.FC<{ kind: 'error' | 'success' | 'info'; children: React.ReactNode; onClose?: () => void }> = ({ kind, children, onClose }) => {
  const c = kind === 'error' ? ['#FDECEA', '#B42318'] : kind === 'success' ? ['#E3F5EA', '#1F7A4A'] : ['#EAF2FF', '#2F5FC0'];
  return (
    <div role={kind === 'error' ? 'alert' : 'status'} style={{ background: c[0], border: `1px solid ${c[1]}`, color: c[1], padding: '12px 16px', marginBottom: 18, display: 'flex', justifyContent: 'space-between', gap: 12, fontSize: '0.92rem' }}>
      <span>{children}</span>
      {onClose && <button type="button" onClick={onClose} style={{ background: 'none', border: 'none', color: 'inherit', cursor: 'pointer', textDecoration: 'underline' }}>Dismiss</button>}
    </div>
  );
};

export const th: React.CSSProperties = { textAlign: 'left', padding: '10px 12px', fontSize: '0.74rem', letterSpacing: '0.08em', textTransform: 'uppercase', color: '#5B6672', borderBottom: '1px solid #E3DED0', background: '#F7F4EC', whiteSpace: 'nowrap' };
export const td: React.CSSProperties = { padding: '12px', borderBottom: '1px solid #EFEBDF', verticalAlign: 'top', fontSize: '0.9rem', color: '#1B2430' };
export const input: React.CSSProperties = { width: '100%', padding: '9px 12px', border: '1px solid #CFC8B6', background: '#fff', color: '#1B2430', fontSize: '0.92rem' };
export const label: React.CSSProperties = { display: 'block', fontSize: '0.74rem', letterSpacing: '0.08em', textTransform: 'uppercase', color: '#5B6672', marginBottom: 4 };

export const Field: React.FC<{ label: string; children: React.ReactNode; hint?: string }> = ({ label: l, children, hint }) => (
  <div style={{ marginBottom: 14 }}>
    <span style={label}>{l}</span>
    {children}
    {hint && <span style={{ display: 'block', color: '#5B6672', fontSize: '0.78rem', marginTop: 3 }}>{hint}</span>}
  </div>
);

export const Stat: React.FC<{ k: string; v: React.ReactNode }> = ({ k, v }) => (
  <div style={{ minWidth: 150 }}>
    <div style={label}>{k}</div>
    <div style={{ color: '#1B2430', fontSize: '1rem' }}>{v}</div>
  </div>
);
