'use client';

import { useEffect } from 'react';
import { getStoredUser, purgeLegacyTokens, syncSession } from '../lib/auth';

/**
 * Keeps the cached profile in step with the real HttpOnly-cookie session (no UI).
 * The server rotates tokens; if the session has ended we drop the cached profile.
 */
export function AuthKeepAlive() {
  useEffect(() => {
    purgeLegacyTokens();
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
