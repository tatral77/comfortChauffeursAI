import type { NextRequest, NextResponse } from 'next/server';

/**
 * Server-side session helpers. Tokens live ONLY in HttpOnly cookies set by the Next.js server;
 * browser JavaScript never sees them (XSS cannot steal a session).
 */
export const ACCESS_COOKIE = 'cc_at';
export const REFRESH_COOKIE = 'cc_rt';
const REFRESH_MAX_AGE = 30 * 24 * 60 * 60;

/** Where the Next.js server reaches NestJS (server-side only, never exposed to the browser). */
export function apiInternalBase(): string {
  return (
    process.env.API_BASE_URL || process.env.NEXT_PUBLIC_API_URL || 'http://localhost:4000'
  ).replace(/\/$/, '');
}

function cookieBase() {
  return {
    httpOnly: true,
    sameSite: 'lax' as const,
    secure: process.env.NODE_ENV === 'production' || process.env.WEB_COOKIE_SECURE === 'true',
    path: '/'
  };
}

export interface ApiSession {
  token: string;
  refreshToken?: string;
  expiresInSeconds: number;
  user?: any;
}

export function setSessionCookies(res: NextResponse, session: ApiSession) {
  res.cookies.set(ACCESS_COOKIE, session.token, {
    ...cookieBase(),
    maxAge: Math.max(60, session.expiresInSeconds - 10)
  });
  if (session.refreshToken) {
    res.cookies.set(REFRESH_COOKIE, session.refreshToken, { ...cookieBase(), maxAge: REFRESH_MAX_AGE });
  }
}

export function clearSessionCookies(res: NextResponse) {
  res.cookies.set(ACCESS_COOKIE, '', { ...cookieBase(), maxAge: 0 });
  res.cookies.set(REFRESH_COOKIE, '', { ...cookieBase(), maxAge: 0 });
}

// Refresh tokens are single-use. Parallel requests that all notice an expired access token must
// share ONE rotation, otherwise the second use would look like token theft and kill the session.
const inFlight = new Map<string, Promise<ApiSession | null>>();
const recent = new Map<string, { at: number; session: ApiSession | null }>();

export async function refreshSession(refreshToken: string): Promise<ApiSession | null> {
  const cached = recent.get(refreshToken);
  if (cached && Date.now() - cached.at < 15000) return cached.session;
  const existing = inFlight.get(refreshToken);
  if (existing) return existing;

  const p = fetch(`${apiInternalBase()}/api/v1/auth/refresh`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ refreshToken }),
    cache: 'no-store'
  })
    .then(async (r) => (r.ok ? ((await r.json()) as ApiSession) : null))
    .catch(() => null)
    .then((session) => {
      recent.set(refreshToken, { at: Date.now(), session });
      setTimeout(() => recent.delete(refreshToken), 20000).unref?.();
      return session;
    })
    .finally(() => inFlight.delete(refreshToken));
  inFlight.set(refreshToken, p);
  return p;
}

/**
 * CSRF defence for cookie-authenticated, state-changing requests: SameSite=Lax cookies plus a
 * same-origin check using Fetch Metadata (preferred) or the Origin header.
 */
export function isSameOrigin(req: NextRequest): boolean {
  const site = req.headers.get('sec-fetch-site');
  if (site) return site === 'same-origin';
  const origin = req.headers.get('origin');
  if (!origin) return false;
  try {
    const host = req.headers.get('x-forwarded-host') || req.headers.get('host');
    return new URL(origin).host === host;
  } catch {
    return false;
  }
}

/** Only same-site relative paths may be used as post-login redirect targets. */
export function safeNextPath(next: string | null | undefined, fallback = '/'): string {
  if (!next || !next.startsWith('/') || next.startsWith('//') || next.includes('\\')) return fallback;
  return next;
}
