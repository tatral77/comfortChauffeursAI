'use client';

import React, { useEffect, useState } from 'react';
import { useRouter } from 'next/navigation';
import { LayoutDashboard, Calendar, User } from 'lucide-react';
import { getStoredUser, clearAuthSession } from '@/lib/auth';
import { PortalShell } from '@/components/PortalShell';
import { UserProfile } from '@comfort-chauffeurs/contracts';

export default function CustomerLayout({ children }: { children: React.ReactNode }) {
  const router = useRouter();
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
    <PortalShell portal="Client Portal" user={user} items={links} onLogout={handleLogout} maxWidth={1100}>
      {children}
    </PortalShell>
  );
}
