'use client';

import React, { useEffect, useState } from 'react';
import { useRouter } from 'next/navigation';
import {
  LayoutDashboard,
  Calendar,
  FileText,
  Mail,
  Shield,
  FileCode,
  Settings,
  Users,
  Plane
} from 'lucide-react';
import { getStoredUser, clearAuthSession } from '@/lib/auth';
import { PortalShell } from '@/components/PortalShell';
import { UserProfile } from '@comfort-chauffeurs/contracts';
import { LoadingState } from '@/components/LoadingState';
import { StaffNotificationBell } from '@/components/StaffNotificationBell';

export default function AdminLayout({ children }: { children: React.ReactNode }) {
  const router = useRouter();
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
        <LoadingState message="Loading operations desk..." />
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
    { href: '/admin/comprehensive', label: 'Event Bookings', icon: Calendar, roles: ['admin', 'operations', 'customer_support', 'finance'] },
    { href: '/admin/pricing', label: 'Pricing', icon: FileText, roles: ['admin', 'operations', 'finance'] },
    { href: '/admin/airports', label: 'Airports', icon: Plane, roles: ['admin', 'operations'] },
    { href: '/admin/quotes', label: 'Quotes', icon: FileText, roles: ['admin', 'operations', 'finance'] },
    { href: '/admin/ride-reviews', label: 'Ride Reviews', icon: Shield, roles: ['admin', 'operations', 'customer_support'] },
    { href: '/admin/payments', label: 'Payments & Refunds', icon: FileText, roles: ['admin', 'finance', 'operations'] },
    { href: '/admin/expenses', label: 'Chauffeur Expenses', icon: FileText, roles: ['admin', 'finance', 'operations'] },
    { href: '/admin/supplier-accounts', label: 'Supplier Accounts', icon: FileText, roles: ['admin', 'finance'] },
    { href: '/admin/finance', label: 'Finance Console', icon: FileText, roles: ['admin', 'finance'] },
    { href: '/admin/reports', label: 'Reports', icon: FileText, roles: ['admin', 'operations', 'finance'] },
    { href: '/admin/enquiries', label: 'Enquiries', icon: Mail, roles: ['admin', 'operations', 'customer_support'] },
    { href: '/admin/customers', label: 'Customers', icon: Users, roles: ['admin', 'operations', 'customer_support'] },
    { href: '/admin/audit', label: 'Audit Log', icon: Shield, roles: ['admin'] },
    { href: '/admin/settings', label: 'Settings', icon: Settings, roles: ['admin'] },
    { href: '/admin/content', label: 'CMS Content', icon: FileCode, roles: ['admin', 'content_editor'] },
    { href: '/admin/site-content', label: 'Site Content', icon: FileText, roles: ['admin', 'operations', 'content_editor'] },
    { href: '/admin/gallery', label: 'Gallery', icon: FileText, roles: ['admin', 'operations', 'content_editor'] }
  ];

  const visibleItems = navItems.filter((item) =>
    item.roles.some((r) => user?.roles.includes(r as any))
  );

  return (
    <PortalShell portal="Staff Desk" user={user} items={visibleItems} onLogout={handleLogout} maxWidth={1440} accountExtra={<StaffNotificationBell />}>
      {children}
    </PortalShell>
  );
}
