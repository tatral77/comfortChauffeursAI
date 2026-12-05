import { NextRequest, NextResponse } from 'next/server';
import {
  ACCESS_COOKIE,
  REFRESH_COOKIE,
  apiInternalBase,
  clearSessionCookies,
  refreshSession,
  setSessionCookies
} from '@/lib/server/session';

export const dynamic = 'force-dynamic';

async function fetchMe(token: string) {
  return fetch(`${apiInternalBase()}/api/v1/me`, {
    headers: { Authorization: `Bearer ${token}` },
    cache: 'no-store'
  }).catch(() => null);
}

/** Returns the current user (never a token). Silently rotates an expired access token. */
export async function GET(req: NextRequest) {
  const access = req.cookies.get(ACCESS_COOKIE)?.value;
  const refresh = req.cookies.get(REFRESH_COOKIE)?.value;

  if (access) {
    const me = await fetchMe(access);
    if (me?.ok) return NextResponse.json({ user: await me.json() });
  }

  if (refresh) {
    const session = await refreshSession(refresh);
    if (session) {
      const res = NextResponse.json({ user: session.user });
      setSessionCookies(res, session);
      return res;
    }
  }

  // The page's own check passes ?quiet=1 so a visitor who is not signed in gets a normal 200 (no red 401 in the browser console).
  const quiet = req.nextUrl.searchParams.get('quiet') === '1';
  const res = NextResponse.json({ user: null }, { status: quiet ? 200 : 401 });
  if (access || refresh) clearSessionCookies(res);
  return res;
}
