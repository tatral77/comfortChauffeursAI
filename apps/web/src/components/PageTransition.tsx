'use client';

import { useEffect, useRef } from 'react';
import { usePathname } from 'next/navigation';

/**
 * Fades the page content in whenever the address changes. It only toggles a class on the main content area, so nothing is
 * re-mounted (the staff and portal menus keep their state) and nothing moves; it is a plain opacity fade, which is skipped
 * for people who ask their device to reduce motion (see .page-enter in globals.css).
 */
export function PageTransition() {
  const pathname = usePathname();
  const first = useRef(true);

  useEffect(() => {
    if (first.current) { first.current = false; return; }
    const el = document.getElementById('main-content');
    if (!el) return;
    el.classList.remove('page-enter');
    void el.offsetWidth; // restart the animation if it was still running
    el.classList.add('page-enter');
    const done = () => el.classList.remove('page-enter');
    el.addEventListener('animationend', done, { once: true });
    return () => el.removeEventListener('animationend', done);
  }, [pathname]);

  return null;
}
