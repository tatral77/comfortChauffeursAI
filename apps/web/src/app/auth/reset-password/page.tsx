'use client';

import React, { Suspense, useState } from 'react';
import Link from 'next/link';
import { useSearchParams } from 'next/navigation';
import { CheckCircle2, KeyRound } from 'lucide-react';
import PasswordInput from '@/components/PasswordInput';
import { AuthCard, AuthError, authLabel } from '@/components/AuthCard';
import { PASSWORD_MIN_LENGTH, resetPassword } from '@/lib/authRecovery';

function ResetForm() {
  const token = useSearchParams()?.get('token') || '';
  const [password, setPassword] = useState('');
  const [confirm, setConfirm] = useState('');
  const [busy, setBusy] = useState(false);
  const [done, setDone] = useState(false);
  const [error, setError] = useState<string | null>(null);

  if (done) {
    return (
      <AuthCard icon={<CheckCircle2 size={28} />} title="Password changed">
        <p role="status" style={{ color: '#E5E7EB', textAlign: 'center', lineHeight: 1.6, marginBottom: '24px' }}>
          Your password has been changed and you have been signed out everywhere. Sign in with your new password. On the phone app, return to the app and sign in there.
        </p>
        <Link href="/auth/login" className="btn btn-primary" style={{ width: '100%', padding: '14px', justifyContent: 'center' }}>
          Sign in
        </Link>
      </AuthCard>
    );
  }

  if (!token) {
    return (
      <AuthCard icon={<KeyRound size={28} />} title="Link not valid">
        <p style={{ color: '#E5E7EB', textAlign: 'center', lineHeight: 1.6, marginBottom: '24px' }}>
          This reset link is incomplete. Please use the link in your email, or ask for a new one.
        </p>
        <Link href="/auth/forgot-password" className="btn btn-primary" style={{ width: '100%', padding: '14px', justifyContent: 'center' }}>
          Ask for a new link
        </Link>
      </AuthCard>
    );
  }

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    if (password.length < PASSWORD_MIN_LENGTH) return setError(`Choose a password of at least ${PASSWORD_MIN_LENGTH} characters.`);
    if (password !== confirm) return setError('The two passwords do not match.');
    setBusy(true);
    try {
      await resetPassword(token, password);
      setDone(true);
    } catch (err: any) {
      setError(err.message);
    } finally {
      setBusy(false);
    }
  };

  return (
    <AuthCard icon={<KeyRound size={28} />} title="Choose a new password" subtitle={`At least ${PASSWORD_MIN_LENGTH} characters. A longer phrase is stronger.`}>
      {error && (
        <>
          <AuthError message={error} />
          {/invalid or has expired/i.test(error) && (
            <p style={{ marginTop: '-8px', marginBottom: '16px', fontSize: '0.88rem' }}>
              <Link href="/auth/forgot-password" style={{ color: 'var(--color-gold)', textDecoration: 'underline' }}>Ask for a new link</Link>
            </p>
          )}
        </>
      )}
      <form onSubmit={submit}>
        <div style={{ marginBottom: '18px' }}>
          <label htmlFor="new-password" style={authLabel}>New password</label>
          <PasswordInput id="new-password" autoComplete="new-password" required minLength={PASSWORD_MIN_LENGTH} value={password} onChange={(e) => setPassword(e.target.value)} placeholder="••••••••••••" />
        </div>
        <div style={{ marginBottom: '24px' }}>
          <label htmlFor="confirm-password" style={authLabel}>Retype new password</label>
          <PasswordInput id="confirm-password" autoComplete="new-password" required minLength={PASSWORD_MIN_LENGTH} value={confirm} onChange={(e) => setConfirm(e.target.value)} placeholder="••••••••••••" />
          {confirm && password !== confirm && <div style={{ color: '#F87171', fontSize: '0.8rem', marginTop: '6px' }}>The passwords do not match yet.</div>}
        </div>
        <button type="submit" disabled={busy} className="btn btn-primary" style={{ width: '100%', padding: '14px', justifyContent: 'center', cursor: busy ? 'not-allowed' : 'pointer' }}>
          {busy ? 'Saving...' : 'Change password'}
        </button>
      </form>
    </AuthCard>
  );
}

export default function ResetPasswordPage() {
  return (
    <Suspense fallback={null}>
      <ResetForm />
    </Suspense>
  );
}
