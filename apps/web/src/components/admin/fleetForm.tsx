'use client';

import React from 'react';

export const inputStyle: React.CSSProperties = {
  width: '100%',
  padding: '9px 10px',
  background: '#1F2937',
  border: '1px solid #374151',
  color: '#F3F4F6',
  borderRadius: '6px',
  marginTop: '4px',
  fontSize: '0.9rem',
  fontFamily: 'inherit'
};

export const buttonGold: React.CSSProperties = {
  background: '#D7B65D',
  color: '#0E1217',
  padding: '9px 18px',
  borderRadius: '6px',
  fontWeight: 700,
  border: 'none',
  cursor: 'pointer',
  fontSize: '0.88rem'
};

export const buttonGhost: React.CSSProperties = {
  background: 'transparent',
  color: '#D1D5DB',
  padding: '8px 14px',
  borderRadius: '6px',
  border: '1px solid #4B5563',
  cursor: 'pointer',
  fontSize: '0.85rem'
};

export function Section({ title, hint, children }: { title: string; hint?: string; children: React.ReactNode }) {
  return (
    <section style={{ background: '#12171B', border: '1px solid #28313E', borderRadius: '10px', padding: '20px', marginBottom: '20px' }}>
      <h2 style={{ fontSize: '1.1rem', color: '#F3F4F6', margin: 0 }}>{title}</h2>
      {hint && <p style={{ color: '#9CA3AF', fontSize: '0.82rem', margin: '4px 0 0 0' }}>{hint}</p>}
      <div style={{ marginTop: '16px' }}>{children}</div>
    </section>
  );
}

export function Grid({ cols = 3, children }: { cols?: number; children: React.ReactNode }) {
  return (
    <div style={{ display: 'grid', gridTemplateColumns: `repeat(auto-fit, minmax(${cols >= 4 ? 150 : 210}px, 1fr))`, gap: '14px', marginBottom: '14px' }}>
      {children}
    </div>
  );
}

export function Field({ label, hint, children }: { label: string; hint?: string; children: React.ReactNode }) {
  return (
    <label style={{ display: 'block' }}>
      <span style={{ fontSize: '0.8rem', color: '#9CA3AF' }}>{label}</span>
      {children}
      {hint && <span style={{ display: 'block', fontSize: '0.74rem', color: '#6B7280', marginTop: '3px' }}>{hint}</span>}
    </label>
  );
}

export function Text(props: React.InputHTMLAttributes<HTMLInputElement> & { label: string; hint?: string }) {
  const { label, hint, ...rest } = props;
  return (
    <Field label={label} hint={hint}>
      <input {...rest} style={{ ...inputStyle, ...(rest.style || {}) }} />
    </Field>
  );
}

export function Area(props: React.TextareaHTMLAttributes<HTMLTextAreaElement> & { label: string; hint?: string }) {
  const { label, hint, ...rest } = props;
  return (
    <Field label={label} hint={hint}>
      <textarea {...rest} style={{ ...inputStyle, minHeight: '90px', resize: 'vertical', ...(rest.style || {}) }} />
    </Field>
  );
}

export function Select(props: React.SelectHTMLAttributes<HTMLSelectElement> & { label: string; hint?: string; children: React.ReactNode }) {
  const { label, hint, children, ...rest } = props;
  return (
    <Field label={label} hint={hint}>
      <select {...rest} style={{ ...inputStyle, ...(rest.style || {}) }}>
        {children}
      </select>
    </Field>
  );
}

export function Check({ label, checked, onChange, hint }: { label: string; checked: boolean; onChange: (v: boolean) => void; hint?: string }) {
  return (
    <label style={{ display: 'flex', gap: '10px', alignItems: 'flex-start', color: '#E5E7EB', fontSize: '0.88rem', cursor: 'pointer', marginTop: '6px' }}>
      <input type="checkbox" checked={checked} onChange={(e) => onChange(e.target.checked)} style={{ marginTop: '3px' }} />
      <span>
        {label}
        {hint && <span style={{ display: 'block', fontSize: '0.74rem', color: '#6B7280' }}>{hint}</span>}
      </span>
    </label>
  );
}

export function Notice({ type, children }: { type: 'success' | 'error'; children: React.ReactNode }) {
  return (
    <div
      role={type === 'error' ? 'alert' : 'status'}
      style={{
        padding: '12px 16px',
        borderRadius: '8px',
        marginBottom: '16px',
        background: type === 'success' ? 'rgba(16, 185, 129, 0.1)' : 'rgba(239, 68, 68, 0.1)',
        border: `1px solid ${type === 'success' ? '#10B981' : '#EF4444'}`,
        color: type === 'success' ? '#6EE7B7' : '#FCA5A5'
      }}
    >
      {children}
    </div>
  );
}

/** £ text input value <-> integer pence. */
export const penceToPounds = (p: unknown): string => (p === null || p === undefined || p === '' ? '' : (Number(p) / 100).toFixed(2));
export const poundsToPence = (v: string): number => Math.round(parseFloat(v || '0') * 100);
export const lines = (v: string): string[] => v.split('\n').map((s) => s.trim()).filter(Boolean);
/** Calendar dates arrive from the API as YYYY-MM-DD. */
export const dateOnly = (v: unknown): string => (v ? String(v).slice(0, 10) : '');
