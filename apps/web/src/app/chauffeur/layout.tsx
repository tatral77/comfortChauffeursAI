'use client';

import React, { useEffect, useState } from 'react';
import { LayoutDashboard, Briefcase, ClipboardCheck, CalendarDays, IdCard } from 'lucide-react';
import { PortalShell } from '../../components/PortalShell';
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
    { href: '/chauffeur/dashboard', label: 'Dashboard', icon: LayoutDashboard },
    { href: '/chauffeur/jobs', label: 'My Jobs', icon: Briefcase },
    { href: '/chauffeur/vehicle-checks', label: 'Vehicle Checks & Defects', icon: ClipboardCheck },
    { href: '/chauffeur/availability', label: 'Shifts & Leave', icon: CalendarDays },
    { href: '/chauffeur/profile', label: 'Licences & Profile', icon: IdCard }
  ];

  return (
    <PortalShell
      portal="Chauffeur Portal"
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
