'use client';

import { useEffect, useState } from 'react';

/** True while the user is typing in a field, so a background refresh never disturbs a half-written form. */
function userIsEditing(): boolean {
  const el = document.activeElement as HTMLElement | null;
  if (!el) return false;
  return el.isContentEditable || ['INPUT', 'TEXTAREA', 'SELECT'].includes(el.tagName);
}

/**
 * Returns a number that goes up every few seconds while the page is visible, and straight away when the
 * tab regains focus. Add it to a page's data-loading effect so changes made elsewhere (the phone app,
 * another admin) appear without a manual refresh.
 */
export function useLiveTick(intervalMs = 10000): number {
  const [tick, setTick] = useState(0);
  useEffect(() => {
    const bump = () => {
      if (document.visibilityState !== 'visible' || !navigator.onLine || userIsEditing()) return;
      setTick((t) => t + 1);
    };
    const timer = setInterval(bump, intervalMs);
    document.addEventListener('visibilitychange', bump);
    window.addEventListener('focus', bump);
    window.addEventListener('online', bump);
    return () => {
      clearInterval(timer);
      document.removeEventListener('visibilitychange', bump);
      window.removeEventListener('focus', bump);
      window.removeEventListener('online', bump);
    };
  }, [intervalMs]);
  return tick;
}
