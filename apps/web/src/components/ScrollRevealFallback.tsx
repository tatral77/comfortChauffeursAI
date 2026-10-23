'use client';

import { useEffect } from 'react';
import { usePathname } from 'next/navigation';

const APP_AREAS = ['/admin', '/customer', '/chauffeur', '/external-chauffeur', '/partner-company', '/auth', '/pay'];
const TARGETS = 'main > section:not(:first-of-type), main .luxury-card, main .included-grid > li, main .steps-grid > li, main .faq-item, body > footer';

/**
 * Scroll reveal for browsers without CSS scroll-driven animations (the CSS in globals.css does the job everywhere else).
 * It plays a Web Animation each time a section scrolls into view from below, on every visit to a page, and it never changes the
 * markup React hydrates (no classes or styles are added), so it cannot cause hydration mismatches.
 */
export function ScrollRevealFallback() {
  const pathname = usePathname() || '/';

  useEffect(() => {
    if (APP_AREAS.some((a) => pathname === a || pathname.startsWith(`${a}/`))) return;
    if (typeof IntersectionObserver === 'undefined' || typeof CSS === 'undefined') return;
    if (CSS.supports('animation-timeline: view()')) return;
    if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) return;

    const wasIn = new WeakMap<Element, boolean>();
    const io = new IntersectionObserver(
      (entries) => {
        for (const e of entries) {
          const before = wasIn.get(e.target) ?? false;
          wasIn.set(e.target, e.isIntersecting);
          // Only when it comes up into view from below, not while scrolling back up past it.
          if (e.isIntersecting && !before && e.boundingClientRect.top > 0) {
            (e.target as HTMLElement).animate(
              [{ opacity: 0, transform: 'translateY(28px)' }, { opacity: 1, transform: 'none' }],
              { duration: 700, easing: 'cubic-bezier(0.2, 0.7, 0.2, 1)', fill: 'backwards' }
            );
          }
        }
      },
      { threshold: 0, rootMargin: '0px 0px -10% 0px' }
    );

    const seen = new WeakSet<Element>();
    const scan = () => {
      document.querySelectorAll(TARGETS).forEach((el) => {
        if (seen.has(el)) return;
        seen.add(el);
        io.observe(el);
      });
    };
    scan();
    const main = document.querySelector('main');
    const mo = new MutationObserver(scan);
    if (main) mo.observe(main, { childList: true, subtree: true });
    return () => {
      mo.disconnect();
      io.disconnect();
    };
  }, [pathname]);

  return null;
}
