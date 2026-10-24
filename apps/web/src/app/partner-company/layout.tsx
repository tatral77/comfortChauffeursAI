'use client';

import React, { useEffect, useState } from 'react';
import { Briefcase, Car, FileCheck, LayoutDashboard, Mail, Receipt, Search, User, UserCog, Users, Wallet } from 'lucide-react';
import { PortalShell } from '../../components/PortalShell';
import { getStoredUser, clearAuthSession } from '../../lib/auth';
import { UserProfile } from '@comfort-chauffeurs/contracts';
import { LoadingState } from '@/components/LoadingState';

export default function PartnerCompanyLayout({ children }: { children: React.ReactNode }) {
  const [user, setUser] = useState<UserProfile | null>(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    const currentUser = getStoredUser();
    if (!currentUser) {
      window.location.href = '/auth/login?redirect=/partner-company/dashboard';
      return;
    }
    const allowed = currentUser.roles.includes('partner_company_coordinator') || currentUser.roles.includes('partner_company_finance') || currentUser.roles.includes('admin') || currentUser.roles.includes('operations');
    if (!allowed) {
      window.location.href = '/customer/dashboard';
      return;
    }
    setUser(currentUser);
    setLoading(false);
  }, []);

  if (loading) {
    return (
      <div style={{ minHeight: '60vh', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
        <LoadingState message="Loading company session..." />
      </div>
    );
  }

  const navLinks = [
    { href: '/partner-company/dashboard', label: 'Dashboard', icon: LayoutDashboard },
    { href: '/partner-company/opportunities', label: 'Available Jobs', icon: Search },
    { href: '/partner-company/offers', label: 'Job Offers', icon: Mail },
    { href: '/partner-company/jobs', label: 'Company Jobs', icon: Briefcase },
    { href: '/partner-company/chauffeurs', label: 'Chauffeurs', icon: Users },
    { href: '/partner-company/vehicles', label: 'Fleet', icon: Car },
    { href: '/partner-company/documents', label: 'Documents', icon: FileCheck },
    { href: '/partner-company/invoices', label: 'Invoices', icon: Receipt },
    { href: '/partner-company/settlements', label: 'Settlements', icon: Wallet },
    { href: '/partner-company/details', label: 'My Details', icon: UserCog },
    { href: '/partner-company/account', label: 'My Account', icon: User }
  ];

  return (
    <PortalShell
      portal="Company Operator"
      user={user}
      items={navLinks}
      onLogout={() => {
        clearAuthSession();
        window.location.href = '/auth/login';
      }}
      maxWidth={1200}
    >
      {children}
    </PortalShell>
  );
}
