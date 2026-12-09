'use client';

import React, { useEffect, useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { Shield, Mail, ArrowRight, AlertCircle, CheckCircle2 } from 'lucide-react';
import { portalFor } from '@/lib/portals';
import { loginUser } from '@/lib/auth';
import PasswordInput from '@/components/PasswordInput';

// Demo shortcuts expose seeded credentials: development builds only, and only when explicitly enabled.
const SHOW_DEMO_LOGINS =
  process.env.NODE_ENV !== 'production' && process.env.NEXT_PUBLIC_SHOW_DEMO_LOGINS === 'true';

export default function LoginPage() {
  const router = useRouter();
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [pending, setPending] = useState(false);
  const [resent, setResent] = useState(false);

  // A link from the booking confirmation carries the email address so the customer only has to type the password.
  useEffect(() => {
    const e = new URLSearchParams(window.location.search).get('email');
    if (e && /^[^\s@]+@[^\s@]+$/.test(e)) setEmail(e.slice(0, 254));
  }, []);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setLoading(true);

    try {
      const res = await loginUser(email, password);
      const next = typeof window !== 'undefined' ? (() => { const q = new URLSearchParams(window.location.search); return q.get('next') || q.get('redirect'); })() : null;
      if (next && next.startsWith('/') && !next.startsWith('//') && !next.includes('\\')) {
        window.location.assign(next);
        return;
      }

      router.push(portalFor(res.user.roles).href);
    } catch (err: any) {
      setError(err.message || 'Login failed. Please check your credentials.');
      setPending(/confirm your email/i.test(err.message || ''));
      setResent(false);
    } finally {
      setLoading(false);
    }
  };

  const fillDemo = (demoEmail: string) => {
    setEmail(demoEmail);
    setPassword('ComfortChauffeur2026!');
  };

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
        <div style={{ textAlign: 'center', marginBottom: '32px' }}>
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
            <Shield size={28} />
          </div>
          <h1 style={{ fontFamily: 'var(--font-serif)', fontSize: '1.8rem', color: '#FFFFFF', marginBottom: '8px' }}>
            Client & Staff Portal
          </h1>
          <p style={{ color: 'var(--color-text-muted)', fontSize: '0.9rem' }}>
            Access verified itineraries, bespoke quotes, and private messages.
          </p>
        </div>

        {error && (
          <div
            role="alert"
            style={{
              backgroundColor: 'rgba(239, 68, 68, 0.1)',
              border: '1px solid var(--color-error)',
              padding: '12px 16px',
              marginBottom: '24px',
              display: 'flex',
              alignItems: 'center',
              gap: '10px',
              color: '#FCA5A5',
              fontSize: '0.88rem'
            }}
          >
            <AlertCircle size={18} />
            <span>{error}</span>
          </div>
        )}
        {pending && email && (
          <div style={{ margin: '-12px 0 24px', fontSize: '0.88rem', color: '#E5E7EB' }}>
            {resent ? (
              <span role="status">A new link is on its way to {email}. Check your inbox.</span>
            ) : (
              <button
                type="button"
                className="btn btn-outline"
                style={{ width: '100%', justifyContent: 'center' }}
                onClick={async () => {
                  await fetch('/api/proxy/auth/email/resend-link', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ email: email.trim() }) }).catch(() => undefined);
                  setResent(true);
                }}
              >
                Send me a new confirmation link
              </button>
            )}
          </div>
        )}

        <form onSubmit={handleSubmit}>
          <div style={{ marginBottom: '20px' }}>
            <label htmlFor="auth-email-address" style={{ display: 'block', fontSize: '0.85rem', color: '#FFFFFF', marginBottom: '8px' }}>
              Email Address
            </label>
            <div style={{ position: 'relative' }}>
              <input
                id="auth-email-address"
                aria-invalid={error ? true : undefined}
                autoComplete="email"
                type="email"
                required
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder="name@example.com"
                style={{
                  width: '100%',
                  padding: '12px 14px 12px 40px',
                  backgroundColor: 'rgba(255,255,255,0.03)',
                  border: '1px solid var(--color-border)',
                  color: '#FFFFFF',
                  fontSize: '0.95rem'
                }}
              />
              <Mail
                size={18}
                color="var(--color-gold)"
                style={{ position: 'absolute', left: '12px', top: '50%', transform: 'translateY(-50%)' }}
              />
            </div>
          </div>

          <div style={{ marginBottom: '24px' }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'baseline', marginBottom: '8px' }}>
              <label htmlFor="auth-password" style={{ fontSize: '0.85rem', color: '#FFFFFF' }}>
                Password
              </label>
              <Link href="/auth/forgot-password" style={{ fontSize: '0.8rem', color: 'var(--color-gold)', textDecoration: 'underline' }}>
                Forgot password?
              </Link>
            </div>
            <PasswordInput
                id="auth-password"
                aria-invalid={error ? true : undefined}
                autoComplete="current-password"
                required
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                placeholder="••••••••••••"
              />
          </div>

          <button
            type="submit"
            disabled={loading}
            className="btn btn-primary"
            style={{ width: '100%', padding: '14px', justifyContent: 'center', fontSize: '0.95rem', cursor: loading ? 'not-allowed' : 'pointer' }}
          >
            {loading ? 'Authenticating...' : 'Sign In Securely'}
            <ArrowRight size={18} />
          </button>
        </form>

        <div style={{ marginTop: '16px', textAlign: 'center' }}>
          <Link
            href={`/auth/magic-link${email ? `?email=${encodeURIComponent(email)}` : ''}`}
            style={{ fontSize: '0.9rem', color: 'var(--color-gold)', textDecoration: 'underline' }}
          >
            Email me a sign-in link instead (customers)
          </Link>
        </div>

        <div style={{ marginTop: '28px', paddingTop: '22px', borderTop: '1px solid var(--color-border)', textAlign: 'center' }}>
          <div style={{ fontSize: '0.8rem', letterSpacing: '0.12em', textTransform: 'uppercase', color: 'var(--color-text-muted)', marginBottom: '12px' }}>
            New to Comfort Chauffeurs?
          </div>
          <Link
            href="/auth/register"
            className="btn"
            style={{ width: '100%', padding: '14px', justifyContent: 'center', fontSize: '0.95rem', border: '1.5px solid var(--color-gold)', color: 'var(--color-gold)', background: 'rgba(215, 182, 93, 0.08)' }}
          >
            Create a free account
          </Link>
          <div style={{ fontSize: '0.82rem', color: 'var(--color-text-muted)', marginTop: '8px' }}>
            Track your trips, quotes and receipts in one place.
          </div>
        </div>

        {/* Quick Demo Logins Helper */}
        {SHOW_DEMO_LOGINS && (
        <div style={{ marginTop: '32px', paddingTop: '20px', borderTop: '1px dashed var(--color-border)', fontSize: '0.8rem' }}>
          <div style={{ color: 'var(--color-gold)', fontWeight: 600, marginBottom: '8px' }}>Quick Demo Access:</div>
          <div style={{ display: 'flex', flexWrap: 'wrap', gap: '8px' }}>
            <button
              type="button"
              onClick={() => fillDemo('chauffeur1@comfortchauffeur.com')}
              style={{ background: 'rgba(215, 182, 93, 0.2)', border: '1px solid var(--color-gold)', color: '#D7B65D', padding: '4px 8px', fontSize: '0.75rem', cursor: 'pointer', fontWeight: 700 }}
            >
              Chauffeur (CH-01)
            </button>
            <button
              type="button"
              onClick={() => fillDemo('customer1@example.com')}
              style={{ background: 'rgba(215, 182, 93, 0.1)', border: '1px solid var(--color-gold)', color: '#FFF', padding: '4px 8px', fontSize: '0.75rem', cursor: 'pointer' }}
            >
              Customer 1
            </button>
            <button
              type="button"
              onClick={() => fillDemo('admin@comfortchauffeur.com')}
              style={{ background: 'rgba(215, 182, 93, 0.1)', border: '1px solid var(--color-gold)', color: '#FFF', padding: '4px 8px', fontSize: '0.75rem', cursor: 'pointer' }}
            >
              Admin
            </button>
            <button
              type="button"
              onClick={() => fillDemo('operations@comfortchauffeur.com')}
              style={{ background: 'rgba(215, 182, 93, 0.1)', border: '1px solid var(--color-gold)', color: '#FFF', padding: '4px 8px', fontSize: '0.75rem', cursor: 'pointer' }}
            >
              Operations
            </button>
          </div>
        </div>
        )}
      </div>
    </div>
  );
}
