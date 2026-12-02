'use client';

import React, { useState } from 'react';
import Link from 'next/link';
import { KeyRound, MailCheck } from 'lucide-react';
import { AuthCard, AuthError, authInput, authLabel } from '@/components/AuthCard';
import { requestPasswordReset } from '@/lib/authRecovery';

export default function ForgotPasswordPage() {
  const [email, setEmail] = useState('');
  React.useEffect(() => {
    const e = new URLSearchParams(window.location.search).get('email');
    if (e && /^[^\s@]+@[^\s@]+$/.test(e)) setEmail(e.slice(0, 254));
  }, []);
  const [busy, setBusy] = useState(false);
  const [sent, setSent] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setBusy(true);
    try {
      await requestPasswordReset(email);
      setSent(true);
    } catch (err: any) {
      setError(err.message);
    } finally {
      setBusy(false);
    }
  };

  if (sent) {
    return (
      <AuthCard icon={<MailCheck size={28} />} title="Check your email">
        <p role="status" style={{ color: '#E5E7EB', textAlign: 'center', lineHeight: 1.6, marginBottom: '24px' }}>
          If an account exists for <strong>{email.trim()}</strong>, we have sent a link to choose a new password. The link is valid for 1 hour. If nothing arrives, check your spam folder.
        </p>
        <Link href="/auth/login" className="btn btn-primary" style={{ width: '100%', padding: '14px', justifyContent: 'center' }}>
          Back to sign in
        </Link>
      </AuthCard>
    );
  }

  return (
    <AuthCard icon={<KeyRound size={28} />} title="Reset your password" subtitle="Enter the email address of your account and we will send you a link.">
      {error && <AuthError message={error} />}
      <form onSubmit={submit}>
        <div style={{ marginBottom: '24px' }}>
          <label htmlFor="forgot-email" style={authLabel}>Email Address</label>
          <input id="forgot-email" type="email" required autoComplete="email" value={email} onChange={(e) => setEmail(e.target.value)} placeholder="name@example.com" style={authInput} />
        </div>
        <button type="submit" disabled={busy} className="btn btn-primary" style={{ width: '100%', padding: '14px', justifyContent: 'center', cursor: busy ? 'not-allowed' : 'pointer' }}>
          {busy ? 'Sending...' : 'Send reset link'}
        </button>
      </form>
      <div style={{ marginTop: '24px', textAlign: 'center', fontSize: '0.88rem', color: 'var(--color-text-muted)' }}>
        <Link href="/auth/login" style={{ color: 'var(--color-gold)', textDecoration: 'underline' }}>Back to sign in</Link>
      </div>
    </AuthCard>
  );
}
