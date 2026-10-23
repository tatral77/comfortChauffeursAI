'use client';

import { useEffect } from 'react';
import { usePathname } from 'next/navigation';

const APP_AREAS = ['/admin', '/customer', '/chauffeur', '/external-chauffeur', '/partner-company', '/auth', '/pay'];

/**
 * Fades sections and cards in as they scroll into view on the public pages. Nothing is hidden until this script has run, so the
 * page is fully readable without JavaScript, and visitors who prefer reduced motion get no animation at all.
 */
export function ScrollReveal() {
  const pathname = usePathname() || '/';

  useEffect(() => {
    const root = document.documentElement;
    if (APP_AREAS.some((a) => pathname === a || pathname.startsWith(`${a}/`))) return;
    if (typeof IntersectionObserver === 'undefined' || window.matchMedia('(prefers-reduced-motion: reduce)').matches) return;

    const seen = new WeakSet<Element>();
    const io = new IntersectionObserver(
      (entries) => {
        for (const e of entries) {
          if (e.isIntersecting) {
            e.target.classList.add('is-in');
            io.unobserve(e.target);
          }
        }
      },
      { threshold: 0, rootMargin: '0px 0px -10% 0px' }
    );

    const scan = () => {
      const targets = document.querySelectorAll<HTMLElement>('main section, main .luxury-card, main .included-grid > li, main .steps-grid > li, main .faq-item, footer');
      let i = 0;
      targets.forEach((el) => {
        if (seen.has(el)) return;
        seen.add(el);
        const r = el.getBoundingClientRect();
        // Whatever is already on screen when the page opens stays as it is: only content further down animates in.
        if (r.top < window.innerHeight * 0.9 && r.bottom > 0) return;
        el.classList.add('rv');
        // Cards that appear together arrive one after another.
        el.style.transitionDelay = el.matches('.luxury-card, .included-grid > li, .steps-grid > li') ? `${(i++ % 4) * 90}ms` : '0ms';
        io.observe(el);
      });
    };

    root.classList.add('reveal-ready');
    scan();
    // Sections that appear later (booking steps, content loaded from the API) are picked up too.
    const mo = new MutationObserver(() => scan());
    const main = document.querySelector('main');
    if (main) mo.observe(main, { childList: true, subtree: true });

    return () => {
      mo.disconnect();
      io.disconnect();
      document.querySelectorAll('.rv').forEach((el) => {
        el.classList.remove('rv', 'is-in');
        (el as HTMLElement).style.transitionDelay = '';
      });
    };
  }, [pathname]);

  return null;
}
