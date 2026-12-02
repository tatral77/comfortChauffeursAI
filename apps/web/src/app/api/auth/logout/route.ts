import { NextRequest, NextResponse } from 'next/server';
import {
  ACCESS_COOKIE,
  REFRESH_COOKIE,
  apiInternalBase,
  clearSessionCookies,
  isSameOrigin,
  refreshSession
} from '@/lib/server/session';

export const dynamic = 'force-dynamic';

/** Revokes the session at the API (all devices) and clears the cookies. */
export async function POST(req: NextRequest) {
  if (!isSameOrigin(req)) return NextResponse.json({ message: 'Forbidden' }, { status: 403 });

  let access = req.cookies.get(ACCESS_COOKIE)?.value;
  const refresh = req.cookies.get(REFRESH_COOKIE)?.value;
  if (!access && refresh) access = (await refreshSession(refresh))?.token;

  if (access) {
    await fetch(`${apiInternalBase()}/api/v1/auth/logout`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${access}` },
      cache: 'no-store'
    }).catch(() => undefined);
  }

  const res = NextResponse.json({ success: true });
  clearSessionCookies(res);
  return res;
}
