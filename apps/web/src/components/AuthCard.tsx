import React from 'react';
import { AlertCircle } from 'lucide-react';

/** The framed card used by the sign-in, sign-up and password recovery pages. */
export function AuthCard({ icon, title, subtitle, children }: { icon: React.ReactNode; title: string; subtitle?: string; children: React.ReactNode }) {
  return (
    <div className="public-light" style={{ minHeight: '80vh', display: 'flex', alignItems: 'center', justifyContent: 'center', padding: '40px 20px' }}>
      <div
        style={{
          width: '100%',
          maxWidth: '460px',
          backgroundColor: 'var(--color-surface)',
          border: '1px solid var(--color-gold-border)',
          padding: '40px 32px',
          boxShadow: '0 20px 40px rgba(0,0,0,0.6)'
        }}
      >
        <div style={{ textAlign: 'center', marginBottom: '28px' }}>
          <div
            style={{
              width: '56px',
              height: '56px',
              margin: '0 auto 16px',
              border: '1px solid var(--color-gold)',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              color: 'var(--color-gold)'
            }}
          >
            {icon}
          </div>
          <h1 style={{ fontFamily: 'var(--font-serif)', fontSize: '1.8rem', color: '#FFFFFF', marginBottom: '8px' }}>{title}</h1>
          {subtitle && <p style={{ color: 'var(--color-text-muted)', fontSize: '0.9rem' }}>{subtitle}</p>}
        </div>
        {children}
      </div>
    </div>
  );
}

export function AuthError({ message }: { message: string }) {
  return (
    <div
      role="alert"
      style={{
        backgroundColor: 'rgba(239, 68, 68, 0.1)',
        border: '1px solid var(--color-error)',
        padding: '12px 16px',
        marginBottom: '20px',
        display: 'flex',
        alignItems: 'center',
        gap: '10px',
        color: '#FCA5A5',
        fontSize: '0.88rem'
      }}
    >
      <AlertCircle size={18} aria-hidden="true" />
      <span>{message}</span>
    </div>
  );
}

export const authLabel: React.CSSProperties = { display: 'block', fontSize: '0.85rem', color: '#FFFFFF', marginBottom: '8px' };
export const authInput: React.CSSProperties = {
  width: '100%',
  padding: '12px 14px',
  backgroundColor: 'rgba(255,255,255,0.03)',
  border: '1px solid var(--color-border)',
  color: '#FFFFFF',
  fontSize: '0.95rem'
};
