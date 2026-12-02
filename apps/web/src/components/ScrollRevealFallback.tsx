'use client';

import { useEffect } from 'react';
import { usePathname } from 'next/navigation';

const APP_AREAS = ['/admin', '/customer', '/chauffeur', '/external-chauffeur', '/partner-company', '/auth', '/pay'];
// Sections only: animating the cards inside them as well made two layers fade at once and looked like flicker.
const TARGETS = 'main > section:not(:first-of-type), body > footer';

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
          // Only when it comes up from below and is still at the very bottom edge: an element that is already well on screen is left
          // alone, because fading it from invisible at that point is what makes it flash.
          if (e.isIntersecting && !before && e.boundingClientRect.top > window.innerHeight * 0.8) {
            (e.target as HTMLElement).animate(
              [{ opacity: 0, transform: 'translateY(32px)' }, { opacity: 1, transform: 'none' }],
              { duration: 800, easing: 'cubic-bezier(0.22, 0.61, 0.36, 1)', fill: 'backwards' }
            );
          }
        }
      },
      // Start a little before the section appears so it is still just off screen when the animation begins.
      { threshold: 0, rootMargin: '0px 0px 8% 0px' }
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
