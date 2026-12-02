'use client';

import React, { useEffect, useState } from 'react';
import { Briefcase, Car, FileCheck, LayoutDashboard, Mail, Receipt, Search, User, UserCog, Wallet } from 'lucide-react';
import { PortalShell } from '../../components/PortalShell';
import { getStoredUser, clearAuthSession } from '../../lib/auth';
import { UserProfile } from '@comfort-chauffeurs/contracts';
import { LoadingState } from '@/components/LoadingState';

export default function ExternalChauffeurLayout({ children }: { children: React.ReactNode }) {
  const [user, setUser] = useState<UserProfile | null>(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    const currentUser = getStoredUser();
    if (!currentUser) {
      window.location.href = '/auth/login?redirect=/external-chauffeur/dashboard';
      return;
    }
    const allowed = currentUser.roles.includes('external_chauffeur') || currentUser.roles.includes('admin') || currentUser.roles.includes('operations');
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
        <LoadingState message="Loading partner session..." />
      </div>
    );
  }

  const navLinks = [
    { href: '/external-chauffeur/dashboard', label: 'Dashboard', icon: LayoutDashboard },
    { href: '/external-chauffeur/opportunities', label: 'Available Jobs', icon: Search },
    { href: '/external-chauffeur/offers', label: 'Job Offers', icon: Mail },
    { href: '/external-chauffeur/jobs', label: 'Committed Jobs', icon: Briefcase },
    { href: '/external-chauffeur/vehicles', label: 'My Vehicles', icon: Car },
    { href: '/external-chauffeur/documents', label: 'Compliance Documents', icon: FileCheck },
    { href: '/external-chauffeur/earnings', label: 'Earnings & Bank', icon: Wallet },
    { href: '/external-chauffeur/invoices', label: 'Invoices', icon: Receipt },
    { href: '/external-chauffeur/details', label: 'My Details', icon: UserCog },
    { href: '/external-chauffeur/account', label: 'My Account', icon: User }
  ];

  return (
    <PortalShell
      portal="Independent Partner"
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
