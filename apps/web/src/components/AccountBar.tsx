'use client';

import React, { useEffect, useState } from 'react';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { LogOut, User } from 'lucide-react';
import { clearAuthSession, getStoredUser, syncSession } from '../lib/auth';

const STAFF = ['admin', 'operations', 'finance', 'customer_support', 'content_editor'];
// These areas draw their own account bar.
const OWN_BAR = ['/customer', '/admin', '/chauffeur', '/auth'];

/**
 * Slim signed-in strip for the public pages, so a signed-in person always sees who they are and can sign out, whichever
 * main-menu page they open. Sticks under the main menu.
 */
export function AccountBar() {
  const pathname = usePathname() || '/';
  const [user, setUser] = useState<{ fullName?: string; roles: string[] } | null>(null);

  useEffect(() => {
    const refresh = () => setUser(getStoredUser() as any);
    refresh();
    syncSession().then((u) => setUser(u as any));
    window.addEventListener('cc-auth-change', refresh);
    window.addEventListener('storage', refresh);
    return () => {
      window.removeEventListener('cc-auth-change', refresh);
      window.removeEventListener('storage', refresh);
    };
  }, []);

  if (!user || OWN_BAR.some((p) => pathname === p || pathname.startsWith(`${p}/`))) return null;

  const roles = user.roles || [];
  const home = roles.includes('company_chauffeur') ? '/chauffeur/dashboard' : roles.some((r) => STAFF.includes(r)) ? '/admin/dashboard' : '/customer/dashboard';
  const portal = roles.includes('company_chauffeur') ? 'Chauffeur portal' : roles.some((r) => STAFF.includes(r)) ? 'Staff portal' : 'Client portal';

  return (
    <div
      role="region"
      aria-label="Your account"
      style={{ position: 'sticky', top: 'var(--header-height)', zIndex: 90, backgroundColor: 'rgba(18, 24, 28, 0.97)', borderBottom: '1px solid var(--color-gold-border)', backdropFilter: 'blur(8px)' }}
    >
      <div className="container" style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: '12px', padding: '8px 0', flexWrap: 'wrap' }}>
        <span style={{ display: 'flex', alignItems: 'center', gap: '8px', color: '#FFFFFF', fontSize: '0.9rem', minWidth: 0 }}>
          <User size={15} color="var(--color-gold)" aria-hidden="true" />
          <span style={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
            Signed in as <strong style={{ fontWeight: 600 }}>{user.fullName || 'you'}</strong>
          </span>
        </span>
        <span style={{ display: 'flex', alignItems: 'center', gap: '10px' }}>
          <Link href={home} style={{ color: 'var(--color-gold)', border: '1px solid var(--color-gold)', padding: '5px 12px', fontSize: '0.82rem', fontFamily: 'var(--font-serif)', whiteSpace: 'nowrap' }}>
            {portal}
          </Link>
          <button
            type="button"
            onClick={() => { clearAuthSession(); window.location.assign('/'); }}
            style={{ display: 'flex', alignItems: 'center', gap: '6px', background: 'transparent', border: '1px solid rgba(255,255,255,0.3)', color: '#DDD', padding: '5px 12px', fontSize: '0.82rem', cursor: 'pointer', whiteSpace: 'nowrap' }}
          >
            <LogOut size={14} aria-hidden="true" />
            <span>Log out</span>
          </button>
        </span>
      </div>
    </div>
  );
}
