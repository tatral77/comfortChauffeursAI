'use client';

import React, { useEffect, useState } from 'react';
import Link from 'next/link';
import { Mail, MailCheck } from 'lucide-react';
import { AuthCard, AuthError, authInput, authLabel } from '@/components/AuthCard';
import { requestMagicLink } from '@/lib/authRecovery';

export default function MagicLinkRequestPage() {
  const [email, setEmail] = useState('');
  const [busy, setBusy] = useState(false);
  const [sent, setSent] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    const e = new URLSearchParams(window.location.search).get('email');
    if (e && /^[^\s@]+@[^\s@]+$/.test(e)) setEmail(e.slice(0, 254));
  }, []);

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setBusy(true);
    try {
      await requestMagicLink(email);
      setSent(true);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Something went wrong.');
    } finally {
      setBusy(false);
    }
  };

  if (sent) {
    return (
      <AuthCard icon={<MailCheck size={28} />} title="Check your email">
        <p role="status" style={{ color: '#E5E7EB', textAlign: 'center', lineHeight: 1.6, marginBottom: '24px' }}>
          If a customer account exists for <strong>{email.trim()}</strong>, we have sent a sign-in link. It works once and is valid for 15 minutes. If nothing arrives, check your spam folder. Chauffeur and staff accounts sign in with a password.
        </p>
        <Link href="/auth/login" className="btn btn-primary" style={{ width: '100%', padding: '14px', justifyContent: 'center' }}>Back to sign in</Link>
      </AuthCard>
    );
  }

  return (
    <AuthCard icon={<Mail size={28} />} title="Email me a sign-in link" subtitle="No password needed. Enter your customer account email and we will send you a one-time link.">
      {error && <AuthError message={error} />}
      <form onSubmit={submit}>
        <div style={{ marginBottom: '24px' }}>
          <label htmlFor="magic-email" style={authLabel}>Email Address</label>
          <input id="magic-email" type="email" required autoComplete="email" value={email} onChange={(e) => setEmail(e.target.value)} placeholder="name@example.com" style={authInput} />
        </div>
        <button type="submit" disabled={busy} className="btn btn-primary" style={{ width: '100%', padding: '14px', justifyContent: 'center', cursor: busy ? 'not-allowed' : 'pointer' }}>
          {busy ? 'Sending...' : 'Send sign-in link'}
        </button>
      </form>
      <div style={{ marginTop: '24px', textAlign: 'center', fontSize: '0.88rem', color: 'var(--color-text-muted)' }}>
        <Link href="/auth/login" style={{ color: 'var(--color-gold)', textDecoration: 'underline' }}>Sign in with a password instead</Link>
      </div>
    </AuthCard>
  );
}
