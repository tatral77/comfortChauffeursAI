'use client';

import React, { useEffect, useState } from 'react';
import Link from 'next/link';
import { usePathname, useRouter } from 'next/navigation';
import { getStoredUser, clearAuthSession } from '../../lib/auth';
import { UserProfile } from '@comfort-chauffeurs/contracts';

export default function ChauffeurLayout({ children }: { children: React.ReactNode }) {
  const [user, setUser] = useState<UserProfile | null>(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    const currentUser = getStoredUser();
    if (!currentUser) {
      window.location.href = '/auth/login?redirect=/chauffeur/dashboard';
      return;
    }
    const isChauffeurOrStaff =
      currentUser.roles.includes('company_chauffeur') ||
      currentUser.roles.includes('admin') ||
      currentUser.roles.includes('operations');

    if (!isChauffeurOrStaff) {
      window.location.href = '/customer/dashboard';
      return;
    }
    setUser(currentUser);
    setLoading(false);
  }, []);

  if (loading) {
    return (
      <div style={{ minHeight: '100vh', background: '#0F1318', color: '#D7B65D', display: 'flex', alignItems: 'center', justifyContent: 'center', fontFamily: 'Mulish, sans-serif' }}>
        Loading chauffeur workspace...
      </div>
    );
  }

  const navLinks = [
    { href: '/chauffeur/dashboard', label: 'Dashboard' },
    { href: '/chauffeur/jobs', label: 'My Jobs' },
    { href: '/chauffeur/vehicle-checks', label: 'Vehicle Checks & Defects' },
    { href: '/chauffeur/availability', label: 'Shifts & Leave' },
    { href: '/chauffeur/profile', label: 'Licences & Profile' },
  ];

  return (
    <div style={{ minHeight: '100vh', background: '#0E1217', color: '#F3F4F6', fontFamily: 'Mulish, sans-serif' }}>
      {/* Top Bar */}
      <header style={{ background: '#161C24', borderBottom: '1px solid #28313E', padding: '14px 24px', display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: '20px' }}>
          <Link href="/chauffeur/dashboard" style={{ textDecoration: 'none', color: '#D7B65D', fontFamily: 'Taviraj, serif', fontSize: '1.25rem', fontWeight: 600, letterSpacing: '0.05em' }}>
            COMFORT CHAUFFEURS <span style={{ fontSize: '0.85rem', color: '#9CA3AF', fontFamily: 'Mulish, sans-serif', borderLeft: '1px solid #374151', paddingLeft: '12px' }}>Chauffeur Portal</span>
          </Link>
          <nav style={{ display: 'flex', gap: '12px' }}>
            {navLinks.map((link) => (
              <Link
                key={link.href}
                href={link.href}
                style={{
                  padding: '6px 14px',
                  borderRadius: '6px',
                  fontSize: '0.875rem',
                  color: '#D1D5DB',
                  textDecoration: 'none',
                  background: '#1F2937'
                }}
              >
                {link.label}
              </Link>
            ))}
          </nav>
        </div>

        <div style={{ display: 'flex', alignItems: 'center', gap: '16px' }}>
          <div style={{ textAlign: 'right' }}>
            <div style={{ fontSize: '0.875rem', fontWeight: 600, color: '#F3F4F6' }}>{user?.fullName}</div>
            <div style={{ fontSize: '0.75rem', color: '#10B981', display: 'flex', alignItems: 'center', justifyContent: 'flex-end', gap: '4px' }}>
              <span style={{ width: '6px', height: '6px', borderRadius: '50%', background: '#10B981' }}></span> Active On Duty
            </div>
          </div>
          <button
            onClick={() => {
              clearAuthSession();
              window.location.href = '/auth/login';
            }}
            style={{
              padding: '6px 12px',
              background: 'transparent',
              border: '1px solid #4B5563',
              borderRadius: '6px',
              color: '#9CA3AF',
              fontSize: '0.8rem',
              cursor: 'pointer'
            }}
          >
            Sign Out
          </button>
        </div>
      </header>

      {/* Main Body */}
      <main style={{ maxWidth: '1200px', margin: '0 auto', padding: '32px 20px' }}>
        {children}
      </main>
    </div>
  );
}
