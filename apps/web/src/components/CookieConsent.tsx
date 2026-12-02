'use client';

import React, { useEffect, useState } from 'react';
import Link from 'next/link';

const KEY = 'cc_cookie_consent';
const OPEN_EVENT = 'cc-open-cookie-settings';

type Choice = 'accepted' | 'rejected';

function readChoice(): Choice | null {
  try {
    const v = localStorage.getItem(KEY);
    return v === 'accepted' || v === 'rejected' ? v : null;
  } catch {
    return null;
  }
}

/** Optional analytics script. Loaded only after "Accept", and only when a Plausible domain is configured. */
function loadAnalytics() {
  const domain = process.env.NEXT_PUBLIC_ANALYTICS_DOMAIN;
  if (!domain || document.getElementById('cc-analytics')) return;
  const s = document.createElement('script');
  s.id = 'cc-analytics';
  s.defer = true;
  s.setAttribute('data-domain', domain);
  s.src = process.env.NEXT_PUBLIC_ANALYTICS_SRC || 'https://plausible.io/js/script.js';
  document.head.appendChild(s);
}

/** Opens the banner again from anywhere (the footer "Cookie settings" link). */
export function openCookieSettings() {
  window.dispatchEvent(new Event(OPEN_EVENT));
}

export function CookieConsent() {
  const [open, setOpen] = useState(false);

  useEffect(() => {
    const choice = readChoice();
    if (choice === 'accepted') loadAnalytics();
    if (!choice) setOpen(true);
    const reopen = () => setOpen(true);
    window.addEventListener(OPEN_EVENT, reopen);
    return () => window.removeEventListener(OPEN_EVENT, reopen);
  }, []);

  const choose = (choice: Choice) => {
    try {
      localStorage.setItem(KEY, choice);
    } catch {
      /* private mode: the choice just applies to this visit */
    }
    if (choice === 'accepted') loadAnalytics();
    setOpen(false);
  };

  if (!open) return null;

  return (
    <div className="cookie-banner" role="dialog" aria-live="polite" aria-label="Cookie preferences">
      <p>
        We use essential cookies to keep you signed in and your booking working. With your permission we also use
        anonymous analytics to improve the site. Read our <Link href="/privacy#cookies">Privacy Notice</Link>.
      </p>
      <div className="cookie-actions">
        <button type="button" className="cookie-btn cookie-reject" onClick={() => choose('rejected')}>Reject</button>
        <button type="button" className="cookie-btn cookie-accept" onClick={() => choose('accepted')}>Accept</button>
      </div>
    </div>
  );
}

export function CookieSettingsLink() {
  return (
    <button type="button" onClick={openCookieSettings} style={{ color: '#94A3B8', background: 'none', border: 0, padding: 0, cursor: 'pointer', font: 'inherit' }}>
      Cookie settings
    </button>
  );
}
