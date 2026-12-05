'use client';

import React from 'react';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { LogOut } from 'lucide-react';
import '../app/portal-light.css';

export interface PortalNavItem {
  href: string;
  label: string;
  icon: React.ComponentType<{ size?: number }>;
}

const ROLE_LABEL: Record<string, string> = {
  admin: 'Administrator', operations: 'Operations', finance: 'Finance', customer_support: 'Customer support', content_editor: 'Content editor',
  company_chauffeur: 'Chauffeur', external_chauffeur: 'Partner chauffeur', partner_company_coordinator: 'Partner company', customer: 'Client'
};

const initials = (name?: string) =>
  (name || '?').trim().split(/\s+/).filter(Boolean).slice(0, 2).map((p) => p[0]?.toUpperCase()).join('') || '?';

/**
 * Shared layout for the signed-in areas: a left side menu (account card, navigation, sign out) beside the page. On narrow
 * screens the menu becomes a compact, scrollable strip under the main menu.
 */
export function PortalShell({
  portal, user, items, onLogout, children, maxWidth = 1280, accountExtra
}: {
  portal: string;
  user: { fullName?: string; roles: string[] } | null;
  items: PortalNavItem[];
  onLogout: () => void;
  children: React.ReactNode;
  maxWidth?: number;
  /** Shown beside the person's name at the top of the side menu (the staff notification bell). */
  accountExtra?: React.ReactNode;
}) {
  const pathname = usePathname() || '';
  const all = user?.roles || [];
  const roles = all.filter((r) => r !== 'customer' || all.length === 1);
  // Each page gets its own browser-tab title, taken from the menu entry for the current section.
  const section = [...items].sort((a, b) => b.href.length - a.href.length).find((i) => pathname === i.href || pathname.startsWith(i.href + '/'));
  const pageTitle = `${section?.label || 'Dashboard'} | ${portal} | Comfort Chauffeurs`;
  React.useEffect(() => {
    // The framework puts the site-wide title back after navigation, so it is re-applied whenever that happens.
    const apply = () => { if (document.title !== pageTitle) document.title = pageTitle; };
    apply();
    const observer = new MutationObserver(apply);
    observer.observe(document.head, { subtree: true, childList: true, characterData: true });
    return () => observer.disconnect();
  }, [pageTitle]);

  return (
    <div className="portal-shell">
      <aside className="portal-side" aria-label={`${portal} menu`}>
        <div className="portal-account">
          <div className="portal-account-top">
            <div className="portal-avatar" aria-hidden="true">{initials(user?.fullName)}</div>
            <div className="portal-account-text">
              <div className="portal-name" title={user?.fullName}>{user?.fullName || 'Signed in'}</div>
              <div className="portal-role">{roles.slice(0, 2).map((r) => ROLE_LABEL[r] || r.replace(/_/g, ' ')).join(' · ')}</div>
            </div>
            {accountExtra && <div className="portal-account-extra">{accountExtra}</div>}
          </div>
          <button type="button" className="portal-signout-top" onClick={onLogout} aria-label={`Sign out ${user?.fullName || ''}`.trim()}>
            <LogOut size={14} aria-hidden="true" />
            <span>Sign out</span>
          </button>
        </div>

        <div className="portal-label">{portal}</div>
        <nav className="portal-nav" aria-label={portal}>
          {items.map((item) => {
            const Icon = item.icon;
            const active = pathname === item.href || pathname.startsWith(item.href + '/');
            return (
              <Link key={item.href} href={item.href} className={`portal-link${active ? ' is-active' : ''}`} aria-current={active ? 'page' : undefined}>
                <Icon size={17} />
                <span>{item.label}</span>
              </Link>
            );
          })}
        </nav>

      </aside>

      <div className="portal-content portal-light">
        <div style={{ maxWidth, margin: '0 auto', width: '100%' }}>{children}</div>
      </div>
    </div>
  );
}
