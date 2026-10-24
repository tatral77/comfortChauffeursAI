'use client';

import React, { useCallback, useEffect, useRef, useState } from 'react';
import { useRouter } from 'next/navigation';
import { Bell, CalendarCheck, Clock, Handshake, MessageSquare, Info, X, CheckCheck } from 'lucide-react';
import { getNotifications, markAllNotificationsAsRead, markNotificationAsRead } from '@/lib/api';

type Group = 'messages' | 'expiry' | 'partners' | 'bookings' | 'other';
interface Item {
  id: string;
  title: string;
  body: string;
  category: string;
  reference?: string;
  data?: Record<string, any>;
  isRead: boolean;
  createdAt: string;
  group?: Group;
}

const TABS: Array<{ key: 'all' | Group; label: string }> = [
  { key: 'all', label: 'All' },
  { key: 'bookings', label: 'Bookings' },
  { key: 'partners', label: 'Work with us' },
  { key: 'messages', label: 'Messages' },
  { key: 'expiry', label: 'Expiring' }
];

const GROUP_ICON: Record<Group, React.ComponentType<{ size?: number }>> = {
  bookings: CalendarCheck,
  partners: Handshake,
  messages: MessageSquare,
  expiry: Clock,
  other: Info
};

/** Same grouping the API sends as `group`; used when an older API does not send it. */
function groupOf(n: Item): Group {
  if (n.group) return n.group;
  const route = String(n.data?.route || '');
  const text = `${n.title || ''} ${n.body || ''}`;
  if (n.category === 'chat' || n.category === 'message') return 'messages';
  if (/expir/i.test(text)) return 'expiry';
  if (/partners|marketplace|supplier|opportunit/i.test(route) || /partner application|compliance document|work with us|supplier|opportunit/i.test(text)) return 'partners';
  if (/\/booking\/|\/bookings|enquir|dispatch/i.test(route) || ['booking_update', 'quote', 'dispatch'].includes(String(n.category))) return 'bookings';
  return 'other';
}

/** The notification names a screen in the phone app; this is the matching page in the staff desk. */
export function staffWebRoute(n: Pick<Item, 'data' | 'reference'>): string {
  const route = String(n.data?.route || '');
  const booking = route.match(/^\/\(admin\)\/booking\/([\w-]+)/);
  if (booking) return `/admin/bookings/${booking[1]}`;
  const office = route.match(/^\/chat\/booking_([\w-]+)/);
  if (office) return `/admin/bookings/${office[1]}`;
  if (route.startsWith('/chat/') && n.data?.bookingId) return `/admin/bookings/${n.data.bookingId}`;
  const map: Record<string, string> = {
    '/(admin)/partners': '/admin/providers',
    '/(admin)/fleet': '/admin/resources',
    '/(admin)/finance': '/admin/finance',
    '/(admin)/dispatch': '/admin/dispatch',
    '/(admin)/enquiries': '/admin/enquiries',
    '/(admin)/marketplace': '/admin/marketplace',
    '/(admin)/supplier-accounts': '/admin/supplier-accounts',
    '/(admin)/refunds': '/admin/payments',
    '/(admin)/reviews': '/admin/ride-reviews',
    '/(admin)/audit': '/admin/audit',
    '/(admin)/bookings': '/admin/bookings',
    '/(admin)/customers': '/admin/customers'
  };
  if (map[route]) return map[route];
  // Messages about a journey without a booking id: the dispatch desk is where they are handled.
  if (route.startsWith('/chat/')) return '/admin/dispatch';
  return '/admin/dashboard';
}

const ago = (iso: string) => {
  const mins = Math.floor((Date.now() - new Date(iso).getTime()) / 60000);
  if (mins < 1) return 'Just now';
  if (mins < 60) return `${mins}m ago`;
  const hours = Math.floor(mins / 60);
  if (hours < 24) return `${hours}h ago`;
  return new Date(iso).toLocaleDateString('en-GB', { day: 'numeric', month: 'short' });
};

/**
 * Bell for the staff desk: unread count, and a panel with every booking, work-with-us, message and expiry notice, filterable by
 * type. Refreshes every 30 seconds and whenever the window regains focus.
 */
export function StaffNotificationBell() {
  const router = useRouter();
  const [items, setItems] = useState<Item[]>([]);
  const [unread, setUnread] = useState(0);
  const [open, setOpen] = useState(false);
  const [tab, setTab] = useState<'all' | Group>('all');
  const [error, setError] = useState('');
  const [pos, setPos] = useState<{ top: number; left: number } | null>(null);
  const btnRef = useRef<HTMLButtonElement>(null);
  const panelRef = useRef<HTMLDivElement>(null);

  const load = useCallback(async () => {
    try {
      const r = await getNotifications(60);
      setItems(r.notifications as Item[]);
      setUnread(r.unreadCount || 0);
      setError('');
    } catch (e: any) {
      setError(e?.message || 'Could not load notifications.');
    }
  }, []);

  useEffect(() => {
    load();
    const t = setInterval(load, 30000);
    const onFocus = () => load();
    window.addEventListener('focus', onFocus);
    return () => {
      clearInterval(t);
      window.removeEventListener('focus', onFocus);
    };
  }, [load]);

  const place = useCallback(() => {
    const btn = btnRef.current;
    if (!btn) return;
    const side = btn.closest('.portal-side')?.getBoundingClientRect();
    const r = btn.getBoundingClientRect();
    if (window.innerWidth <= 900) setPos({ top: r.bottom + 8, left: 8 });
    else setPos({ top: Math.max(r.top - 8, 72), left: (side ? side.right : r.right) + 10 });
  }, []);

  useEffect(() => {
    if (!open) return;
    place();
    load();
    const close = (e: MouseEvent) => {
      if (panelRef.current?.contains(e.target as Node) || btnRef.current?.contains(e.target as Node)) return;
      setOpen(false);
    };
    const esc = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setOpen(false);
        btnRef.current?.focus();
      }
    };
    document.addEventListener('mousedown', close);
    document.addEventListener('keydown', esc);
    window.addEventListener('resize', place);
    return () => {
      document.removeEventListener('mousedown', close);
      document.removeEventListener('keydown', esc);
      window.removeEventListener('resize', place);
    };
  }, [open, place, load]);

  const unreadIn = (g: 'all' | Group) => items.filter((n) => !n.isRead && (g === 'all' || groupOf(n) === g)).length;
  const shown = items.filter((n) => tab === 'all' || groupOf(n) === tab);

  const openItem = async (n: Item) => {
    if (!n.isRead) {
      setItems((prev) => prev.map((x) => (x.id === n.id ? { ...x, isRead: true } : x)));
      setUnread((u) => Math.max(0, u - 1));
      markNotificationAsRead(n.id).catch(() => load());
    }
    setOpen(false);
    router.push(staffWebRoute(n));
  };

  const markAll = async () => {
    setItems((prev) => prev.map((x) => ({ ...x, isRead: true })));
    setUnread(0);
    markAllNotificationsAsRead().catch(() => load());
  };

  return (
    <>
      <button
        ref={btnRef}
        type="button"
        className="nb-btn"
        onClick={() => setOpen((o) => !o)}
        aria-haspopup="dialog"
        aria-expanded={open}
        aria-label={`Notifications${unread ? `, ${unread} unread` : ''}`}
        title="Notifications"
      >
        <Bell size={18} aria-hidden="true" />
        {unread > 0 && <span className="nb-badge">{unread > 99 ? '99+' : unread}</span>}
      </button>

      {open && pos && (
        <div ref={panelRef} className="nb-panel" role="dialog" aria-label="Notifications" style={{ top: pos.top, left: pos.left }}>
          <div className="nb-head">
            <strong>Notifications</strong>
            <span className="nb-head-actions">
              {unread > 0 && (
                <button type="button" onClick={markAll} className="nb-link"><CheckCheck size={14} aria-hidden="true" /> Mark all read</button>
              )}
              <button type="button" onClick={() => setOpen(false)} className="nb-x" aria-label="Close notifications"><X size={16} aria-hidden="true" /></button>
            </span>
          </div>

          <div className="nb-tabs" role="tablist" aria-label="Notification types">
            {TABS.map((t) => {
              const n = unreadIn(t.key);
              return (
                <button key={t.key} type="button" role="tab" aria-selected={tab === t.key} className={`nb-tab${tab === t.key ? ' is-active' : ''}`} onClick={() => setTab(t.key)}>
                  {t.label}
                  {n > 0 && <span className="nb-tab-n">{n}</span>}
                </button>
              );
            })}
          </div>

          <div className="nb-list">
            {error && <div className="nb-error">{error}</div>}
            {!error && shown.length === 0 && <div className="nb-empty">{tab === 'all' ? 'You are all caught up.' : 'Nothing here.'}</div>}
            {shown.map((n) => {
              const g = groupOf(n);
              const Icon = GROUP_ICON[g];
              return (
                <button key={n.id} type="button" className={`nb-item${n.isRead ? '' : ' is-unread'}`} onClick={() => openItem(n)}>
                  <span className={`nb-ico nb-ico-${g}`}><Icon size={16} aria-hidden="true" /></span>
                  <span className="nb-text">
                    <span className="nb-title">{n.title}</span>
                    <span className="nb-body">{n.body}</span>
                    <span className="nb-meta">{n.reference ? `${n.reference} · ` : ''}{ago(n.createdAt)}</span>
                  </span>
                  {!n.isRead && <span className="nb-dot" aria-label="Unread" />}
                </button>
              );
            })}
          </div>
        </div>
      )}
    </>
  );
}
