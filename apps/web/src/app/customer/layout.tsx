'use client';

import React, { useEffect, useState } from 'react';
import Link from 'next/link';
import { usePathname, useRouter } from 'next/navigation';
import { LayoutDashboard, Calendar, FileText, User, LogOut, ShieldCheck } from 'lucide-react';
import { getStoredUser, clearAuthSession } from '@/lib/auth';
import { UserProfile } from '@comfort-chauffeurs/contracts';

export default function CustomerLayout({ children }: { children: React.ReactNode }) {
  const router = useRouter();
  const pathname = usePathname();
  const [user, setUser] = useState<UserProfile | null>(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    const u = getStoredUser();
    if (!u) {
      router.push('/auth/login');
      return;
    }
    setUser(u);
    setLoading(false);
  }, [router]);

  const handleLogout = () => {
    clearAuthSession();
    router.push('/auth/login');
  };

  if (loading) {
    return (
      <div style={{ minHeight: '60vh', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
        <div style={{ color: 'var(--color-gold)', fontFamily: 'var(--font-serif)' }}>Loading portal session...</div>
      </div>
    );
  }

  const links = [
    { href: '/customer/dashboard', label: 'Dashboard', icon: LayoutDashboard },
    { href: '/customer/bookings', label: 'My Bookings', icon: Calendar },
    { href: '/customer/profile', label: 'Profile', icon: User }
  ];

  return (
    <div style={{ minHeight: '85vh', backgroundColor: 'var(--color-bg)' }}>
      {/* Portal Top Bar */}
      <div
        style={{
          backgroundColor: 'rgba(18, 24, 28, 0.95)',
          borderBottom: '1px solid var(--color-gold-border)',
          padding: '14px 0'
        }}
      >
        <div className="container" style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', flexWrap: 'wrap', gap: '16px' }}>
          <div style={{ display: 'flex', alignItems: 'center', flexWrap: 'wrap', gap: '8px 12px', minWidth: 0 }}>
            <span style={{ fontSize: '0.8rem', textTransform: 'uppercase', letterSpacing: '0.1em', color: 'var(--color-gold)', border: '1px solid var(--color-gold)', padding: '2px 8px' }}>
              Client Portal
            </span>
            <span style={{ color: '#FFFFFF', fontSize: '0.95rem', fontWeight: 500 }}>
              Welcome, {user?.fullName}
            </span>
          </div>

          <div style={{ display: 'flex', alignItems: 'center', flexWrap: 'wrap', gap: '12px 20px', maxWidth: '100%' }}>
            <nav aria-label="Client portal" style={{ display: 'flex', flexWrap: 'wrap', gap: '8px' }}>
              {links.map((link) => {
                const Icon = link.icon;
                const active = pathname === link.href || pathname?.startsWith(link.href + '/');
                return (
                  <Link
                    key={link.href}
                    href={link.href}
                    style={{
                      display: 'flex',
                      alignItems: 'center',
                      gap: '6px',
                      padding: '6px 14px',
                      fontSize: '0.85rem',
                      fontFamily: 'var(--font-serif)',
                      color: active ? 'var(--color-gold)' : '#DDD',
                      backgroundColor: active ? 'rgba(215, 182, 93, 0.1)' : 'transparent',
                      border: active ? '1px solid var(--color-gold)' : '1px solid transparent',
                      whiteSpace: 'nowrap',
                      flexShrink: 0,
                      transition: 'all 0.2s'
                    }}
                  >
                    <Icon size={15} />
                    <span>{link.label}</span>
                  </Link>
                );
              })}
            </nav>

            <button
              onClick={handleLogout}
              type="button"
              style={{
                display: 'flex',
                alignItems: 'center',
                gap: '6px',
                background: 'transparent',
                border: '1px solid var(--color-border)',
                color: '#AAA',
                padding: '6px 12px',
                fontSize: '0.82rem',
                cursor: 'pointer'
              }}
            >
              <LogOut size={14} />
              <span>Sign Out</span>
            </button>
          </div>
        </div>
      </div>

      <div className="container" style={{ padding: '32px 16px', minWidth: 0 }}>
        {children}
      </div>
    </div>
  );
}
