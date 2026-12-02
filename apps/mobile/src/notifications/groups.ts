export type NotificationGroup = 'messages' | 'expiry' | 'partners' | 'bookings' | 'other';

export const GROUP_TABS: Array<{ key: 'all' | NotificationGroup; label: string }> = [
  { key: 'all', label: 'All' },
  { key: 'bookings', label: 'Bookings' },
  { key: 'partners', label: 'Work with us' },
  { key: 'messages', label: 'Messages' },
  { key: 'expiry', label: 'Expiring' }
];

/** The type a notice belongs to. The API sends it as `group`; the same rules are applied here for older servers. */
export function groupOf(n: { group?: string; category?: string; title?: string; body?: string; data?: any }): NotificationGroup {
  if (n.group === 'messages' || n.group === 'expiry' || n.group === 'partners' || n.group === 'bookings' || n.group === 'other') return n.group;
  const route = String(n.data?.route || '');
  const text = `${n.title || ''} ${n.body || ''}`;
  if (n.category === 'chat' || n.category === 'message') return 'messages';
  if (/expir/i.test(text)) return 'expiry';
  if (/partners|marketplace|supplier|opportunit/i.test(route) || /partner application|compliance document|work with us|supplier|opportunit/i.test(text)) return 'partners';
  if (/\/booking\/|\/bookings|enquir|dispatch/i.test(route) || ['booking_update', 'quote', 'dispatch'].includes(String(n.category))) return 'bookings';
  return 'other';
}
