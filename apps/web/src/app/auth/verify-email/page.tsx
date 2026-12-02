'use client';

import React, { Suspense, useEffect, useRef, useState } from 'react';
import Link from 'next/link';
import { useSearchParams } from 'next/navigation';
import { CheckCircle2, MailWarning } from 'lucide-react';
import { AuthCard } from '@/components/AuthCard';
import { confirmEmailAndSignIn } from '@/lib/auth';
import { portalFor } from '@/lib/portals';

function Verify() {
  const token = useSearchParams()?.get('token') || '';
  const [state, setState] = useState<'working' | 'ok' | 'failed'>(token ? 'working' : 'failed');
  const [message, setMessage] = useState(token ? '' : 'This link is incomplete. Please use the link in your email.');
  const started = useRef(false);

  useEffect(() => {
    if (!token || started.current) return;
    started.current = true; // a link works once; do not use it twice in development double-mounts
    confirmEmailAndSignIn(token)
      .then((r) => {
        // A booking's new account: the portal is now on and the customer is signed in, so go straight to it.
        if (r.activated && r.user) { window.location.assign(portalFor(r.user.roles).href); return; }
        setState('ok');
      })
      .catch((e) => {
        setMessage(e.message);
        setState('failed');
      });
  }, [token]);

  if (state === 'working') {
    return (
      <AuthCard icon={<MailWarning size={28} />} title="Confirming your email">
        <p role="status" style={{ color: '#E5E7EB', textAlign: 'center' }}>One moment...</p>
      </AuthCard>
    );
  }
  if (state === 'ok') {
    return (
      <AuthCard icon={<CheckCircle2 size={28} />} title="Email confirmed">
        <p role="status" style={{ color: '#E5E7EB', textAlign: 'center', lineHeight: 1.6, marginBottom: '24px' }}>Thank you. Your email address is confirmed.</p>
        <Link href="/auth/login" className="btn btn-primary" style={{ width: '100%', padding: '14px', justifyContent: 'center' }}>Sign in</Link>
      </AuthCard>
    );
  }
  return (
    <AuthCard icon={<MailWarning size={28} />} title="Link not valid">
      <p role="alert" style={{ color: '#FCA5A5', textAlign: 'center', lineHeight: 1.6, marginBottom: '24px' }}>{message || 'This link is invalid or has expired.'}</p>
      <Link href="/auth/login" className="btn btn-primary" style={{ width: '100%', padding: '14px', justifyContent: 'center' }}>Go to sign in</Link>
    </AuthCard>
  );
}

export default function VerifyEmailPage() {
  return (
    <Suspense fallback={null}>
      <Verify />
    </Suspense>
  );
}
