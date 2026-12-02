import { NextRequest, NextResponse } from 'next/server';
import {
  REFRESH_COOKIE,
  clearSessionCookies,
  refreshSession,
  safeNextPath,
  setSessionCookies
} from '@/lib/server/session';

export const dynamic = 'force-dynamic';

/**
 * Landing point used by middleware when a protected page is requested with an expired access
 * cookie but a valid refresh cookie: rotate, set fresh cookies, then continue to the page.
 */
export async function GET(req: NextRequest) {
  const next = safeNextPath(req.nextUrl.searchParams.get('next'), '/');
  const refresh = req.cookies.get(REFRESH_COOKIE)?.value;
  const session = refresh ? await refreshSession(refresh) : null;

  if (!session) {
    const login = new URL('/auth/login', req.url);
    login.searchParams.set('next', next);
    const res = NextResponse.redirect(login);
    clearSessionCookies(res);
    return res;
  }

  const res = NextResponse.redirect(new URL(next, req.url));
  setSessionCookies(res, session);
  return res;
}
