'use client';

import React, { useEffect, useState } from 'react';
import Link from 'next/link';
import { usePathname, useRouter } from 'next/navigation';
import {
  LayoutDashboard,
  Calendar,
  FileText,
  Mail,
  Shield,
  FileCode,
  Users,
  LogOut
} from 'lucide-react';
import { getStoredUser, clearAuthSession } from '@/lib/auth';
import { UserProfile } from '@comfort-chauffeurs/contracts';

export default function AdminLayout({ children }: { children: React.ReactNode }) {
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

    const isStaff = u.roles.some((r) =>
      ['admin', 'operations', 'finance', 'customer_support', 'content_editor'].includes(r)
    );

    if (!isStaff) {
      router.push('/customer/dashboard');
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
        <div style={{ color: 'var(--color-gold)', fontFamily: 'var(--font-serif)' }}>Loading operations desk...</div>
      </div>
    );
  }

  const navItems = [
    { href: '/admin/dashboard', label: 'Dashboard', icon: LayoutDashboard, roles: ['admin', 'operations', 'finance', 'customer_support'] },
    { href: '/admin/dispatch', label: 'Dispatch Console', icon: Calendar, roles: ['admin', 'operations'] },
    { href: '/admin/marketplace', label: 'Supplier Marketplace', icon: Users, roles: ['admin', 'operations'] },
    { href: '/admin/resources', label: 'Fleet & Chauffeurs', icon: Users, roles: ['admin', 'operations'] },
    { href: '/admin/providers', label: 'Partners & Compliance', icon: Users, roles: ['admin', 'operations', 'finance'] },
    { href: '/admin/bookings', label: 'Bookings', icon: Calendar, roles: ['admin', 'operations', 'customer_support'] },
    { href: '/admin/quotes', label: 'Quotes', icon: FileText, roles: ['admin', 'operations', 'finance'] },
    { href: '/admin/ride-reviews', label: 'Ride Reviews', icon: Shield, roles: ['admin', 'operations', 'customer_support'] },
    { href: '/admin/payments', label: 'Payments & Refunds', icon: FileText, roles: ['admin', 'finance', 'operations'] },
    { href: '/admin/supplier-accounts', label: 'Supplier Accounts', icon: FileText, roles: ['admin', 'finance'] },
    { href: '/admin/enquiries', label: 'Enquiries', icon: Mail, roles: ['admin', 'operations', 'customer_support'] },
    { href: '/admin/customers', label: 'Customers', icon: Users, roles: ['admin', 'operations', 'customer_support'] },
    { href: '/admin/audit', label: 'Audit Log', icon: Shield, roles: ['admin'] },
    { href: '/admin/content', label: 'CMS Content', icon: FileCode, roles: ['admin', 'content_editor'] },
    { href: '/admin/site-content', label: 'Site Content', icon: FileText, roles: ['admin', 'operations', 'content_editor'] }
  ];

  const visibleItems = navItems.filter((item) =>
    item.roles.some((r) => user?.roles.includes(r as any))
  );

  return (
    <div style={{ minHeight: '90vh', backgroundColor: '#0B0F12', color: '#ECEEF0' }}>
      {/* Top Staff Bar */}
      <div
        style={{
          backgroundColor: '#12171B',
          borderBottom: '1px solid rgba(215, 182, 93, 0.3)',
          padding: '12px 24px',
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'space-between',
          flexWrap: 'wrap',
          gap: '16px'
        }}
      >
        <div style={{ display: 'flex', alignItems: 'center', gap: '16px' }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
            <span style={{ fontSize: '0.75rem', textTransform: 'uppercase', letterSpacing: '0.12em', color: 'var(--color-gold)', border: '1px solid var(--color-gold)', padding: '2px 8px', fontWeight: 600 }}>
              Staff Desk
            </span>
            <span style={{ fontFamily: 'var(--font-serif)', fontSize: '1rem', color: '#FFFFFF', fontWeight: 600 }}>
              Comfort Chauffeurs Operations
            </span>
          </div>

          <div style={{ display: 'flex', gap: '6px' }}>
            {user?.roles.map((r) => (
              <span
                key={r}
                style={{
                  fontSize: '0.7rem',
                  textTransform: 'uppercase',
                  backgroundColor: 'rgba(215, 182, 93, 0.1)',
                  color: 'var(--color-gold)',
                  padding: '2px 6px'
                }}
              >
                {r}
              </span>
            ))}
          </div>
        </div>

        <div style={{ display: 'flex', alignItems: 'center', gap: '16px' }}>
          <span style={{ fontSize: '0.85rem', color: '#AAA' }}>
            Signed in as <strong>{user?.fullName}</strong>
          </span>
          <button
            onClick={handleLogout}
            type="button"
            style={{
              display: 'flex',
              alignItems: 'center',
              gap: '6px',
              background: 'transparent',
              border: '1px solid rgba(255,255,255,0.2)',
              color: '#DDD',
              padding: '6px 12px',
              fontSize: '0.8rem',
              cursor: 'pointer'
            }}
          >
            <LogOut size={14} />
            <span>Sign Out</span>
          </button>
        </div>
      </div>

      {/* Navigation Sub-Bar */}
      <div
        style={{
          backgroundColor: '#0E1317',
          borderBottom: '1px solid var(--color-border)',
          padding: '0 24px',
          overflowX: 'auto'
        }}
      >
        <nav style={{ display: 'flex', gap: '4px' }}>
          {visibleItems.map((item) => {
            const Icon = item.icon;
            const active = pathname === item.href || pathname?.startsWith(item.href + '/');
            return (
              <Link
                key={item.href}
                href={item.href}
                style={{
                  display: 'flex',
                  alignItems: 'center',
                  gap: '8px',
                  padding: '12px 18px',
                  fontSize: '0.88rem',
                  fontFamily: 'var(--font-serif)',
                  color: active ? 'var(--color-gold)' : '#AAA',
                  borderBottom: active ? '2px solid var(--color-gold)' : '2px solid transparent',
                  backgroundColor: active ? 'rgba(215, 182, 93, 0.05)' : 'transparent',
                  whiteSpace: 'nowrap',
                  transition: 'all 0.2s'
                }}
              >
                <Icon size={16} />
                <span>{item.label}</span>
              </Link>
            );
          })}
        </nav>
      </div>

      {/* Main Admin Content Container */}
      <div style={{ maxWidth: '1440px', margin: '0 auto', padding: '32px 24px' }}>
        {children}
      </div>
    </div>
  );
}
