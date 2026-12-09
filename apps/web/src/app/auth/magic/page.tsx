'use client';

import React, { Suspense, useEffect, useRef, useState } from 'react';
import Link from 'next/link';
import { useSearchParams } from 'next/navigation';
import { MailWarning } from 'lucide-react';
import { AuthCard } from '@/components/AuthCard';
import { signInWithMagicLink } from '@/lib/auth';
import { portalFor } from '@/lib/portals';

function Magic() {
  const token = useSearchParams()?.get('token') || '';
  const [failed, setFailed] = useState(!token);
  const [message, setMessage] = useState(token ? '' : 'This link is incomplete. Please use the link in your email.');
  const started = useRef(false);

  useEffect(() => {
    if (!token || started.current) return;
    started.current = true; // the link works once; do not use it twice on a development double-mount
    signInWithMagicLink(token)
      .then((r) => window.location.assign(portalFor(r.user.roles).href))
      .catch((e) => { setMessage(e.message); setFailed(true); });
  }, [token]);

  if (!failed) {
    return (
      <AuthCard icon={<MailWarning size={28} />} title="Signing you in">
        <p role="status" style={{ color: '#E5E7EB', textAlign: 'center' }}>One moment...</p>
      </AuthCard>
    );
  }
  return (
    <AuthCard icon={<MailWarning size={28} />} title="Link not valid">
      <p role="alert" style={{ color: '#FCA5A5', textAlign: 'center', lineHeight: 1.6, marginBottom: '24px' }}>{message || 'This link is invalid or has expired.'}</p>
      <Link href="/auth/magic-link" className="btn btn-primary" style={{ width: '100%', padding: '14px', justifyContent: 'center' }}>Email me a new link</Link>
    </AuthCard>
  );
}

export default function MagicPage() {
  return (
    <Suspense fallback={null}>
      <Magic />
    </Suspense>
  );
}
