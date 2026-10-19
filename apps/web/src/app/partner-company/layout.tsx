'use client';

import React, { useEffect, useState } from 'react';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { getStoredUser, clearAuthSession } from '../../lib/auth';
import { UserProfile } from '@comfort-chauffeurs/contracts';

export default function PartnerCompanyLayout({ children }: { children: React.ReactNode }) {
  const [user, setUser] = useState<UserProfile | null>(null);
  const [loading, setLoading] = useState(true);
  const pathname = usePathname();

  useEffect(() => {
    const currentUser = getStoredUser();
    if (!currentUser) {
      window.location.href = '/auth/login?redirect=/partner-company/dashboard';
      return;
    }
    const isCompanyOrStaff =
      currentUser.roles.includes('partner_company_coordinator') ||
      currentUser.roles.includes('partner_company_finance') ||
      currentUser.roles.includes('admin') ||
      currentUser.roles.includes('operations');

    if (!isCompanyOrStaff) {
      window.location.href = '/customer/dashboard';
      return;
    }
    setUser(currentUser);
    setLoading(false);
  }, []);

  if (loading) {
    return (
      <div style={{ minHeight: '100vh', background: '#0F1318', color: '#D7B65D', display: 'flex', alignItems: 'center', justifyContent: 'center', fontFamily: 'Mulish, sans-serif' }}>
        Loading Partner Company Portal...
      </div>
    );
  }

  const navLinks = [
    { href: '/partner-company/dashboard', label: 'Dashboard' },
    { href: '/partner-company/opportunities', label: 'Available Jobs' },
    { href: '/partner-company/account', label: 'My Account' },
    { href: '/partner-company/offers', label: 'Job Offers' },
    { href: '/partner-company/jobs', label: 'Company Jobs' },
    { href: '/partner-company/chauffeurs', label: 'Chauffeurs' },
    { href: '/partner-company/vehicles', label: 'Fleet' },
    { href: '/partner-company/documents', label: 'Documents' },
    { href: '/partner-company/invoices', label: 'Invoices' },
    { href: '/partner-company/settlements', label: 'Settlements' },
  ];

  return (
    <div style={{ minHeight: '100vh', background: '#0E1217', color: '#F3F4F6', fontFamily: 'Mulish, sans-serif' }}>
      <header style={{ background: '#161C24', borderBottom: '1px solid #28313E', padding: '14px 24px', display: 'flex', alignItems: 'center', justifyContent: 'space-between', flexWrap: 'wrap', gap: '16px' }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: '20px' }}>
          <Link href="/partner-company/dashboard" style={{ textDecoration: 'none', color: '#D7B65D', fontFamily: 'Taviraj, serif', fontSize: '1.25rem', fontWeight: 600, letterSpacing: '0.05em' }}>
            COMFORT CHAUFFEURS <span style={{ fontSize: '0.85rem', color: '#9CA3AF', fontFamily: 'Mulish, sans-serif', borderLeft: '1px solid #374151', paddingLeft: '12px' }}>Company Operator</span>
          </Link>
          <nav style={{ display: 'flex', gap: '8px', flexWrap: 'wrap' }}>
            {navLinks.map((link) => {
              const active = pathname === link.href;
              return (
                <Link
                  key={link.href}
                  href={link.href}
                  style={{
                    padding: '6px 12px',
                    borderRadius: '4px',
                    fontSize: '0.9rem',
                    textDecoration: 'none',
                    fontWeight: active ? 700 : 500,
                    background: active ? '#28313E' : 'transparent',
                    color: active ? '#D7B65D' : '#D1D5DB'
                  }}
                >
                  {link.label}
                </Link>
              );
            })}
          </nav>
        </div>

        <div style={{ display: 'flex', alignItems: 'center', gap: '16px' }}>
          <span style={{ fontSize: '0.85rem', color: '#9CA3AF' }}>
            {user?.fullName} <span style={{ color: '#D7B65D' }}>(Fleet Coordinator)</span>
          </span>
          <button
            onClick={() => {
              clearAuthSession();
              window.location.href = '/auth/login';
            }}
            style={{
              background: 'transparent',
              border: '1px solid #374151',
              color: '#9CA3AF',
              padding: '4px 10px',
              borderRadius: '4px',
              cursor: 'pointer',
              fontSize: '0.8rem'
            }}
          >
            Log Out
          </button>
        </div>
      </header>

      <main style={{ padding: '32px 24px', maxWidth: '1200px', margin: '0 auto' }}>
        {children}
      </main>
    </div>
  );
}
