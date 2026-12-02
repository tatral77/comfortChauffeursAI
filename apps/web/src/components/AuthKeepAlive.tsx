'use client';

import { useEffect } from 'react';
import { getStoredUser, purgeLegacyTokens, syncSession } from '../lib/auth';

let patched = false;

/**
 * If the server says the session has ended (401 from the gateway) while this browser still believes someone is signed in,
 * drop the stale profile and send them to sign in, then straight back to the page they were on. Without this, a page left
 * open past the end of the session just shows an error.
 */
function redirectOnExpiredSession() {
  if (patched || typeof window === 'undefined') return;
  patched = true;
  const original = window.fetch.bind(window);
  let redirecting = false;
  window.fetch = async (input: RequestInfo | URL, init?: RequestInit) => {
    const res = await original(input, init);
    try {
      const url = typeof input === 'string' ? input : input instanceof URL ? input.pathname : (input as Request).url;
      if (res.status === 401 && !redirecting && url.includes('/api/proxy/') && getStoredUser() && !window.location.pathname.startsWith('/auth/')) {
        // Confirm with the session endpoint first, so one odd 401 does not sign anyone out.
        const still = await syncSession();
        if (!still) {
          redirecting = true;
          window.location.assign(`/auth/login?next=${encodeURIComponent(window.location.pathname + window.location.search)}`);
        }
      }
    } catch {
      /* never let this helper break a request */
    }
    return res;
  };
}

/**
 * Keeps the cached profile in step with the real HttpOnly-cookie session (no UI).
 * The server rotates tokens; if the session has ended we drop the cached profile.
 */
export function AuthKeepAlive() {
  useEffect(() => {
    purgeLegacyTokens();
    redirectOnExpiredSession();
    const check = () => {
      if (getStoredUser()) syncSession();
    };
    check();
    const timer = setInterval(check, 5 * 60 * 1000);
    const onVisible = () => {
      if (document.visibilityState === 'visible') check();
    };
    document.addEventListener('visibilitychange', onVisible);
    return () => {
      clearInterval(timer);
      document.removeEventListener('visibilitychange', onVisible);
    };
  }, []);
  return null;
}
