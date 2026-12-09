import { NextRequest, NextResponse } from 'next/server';
import {
  ACCESS_COOKIE,
  REFRESH_COOKIE,
  apiInternalBase,
  clearSessionCookies,
  isSameOrigin,
  refreshSession,
  setSessionCookies,
  type ApiSession
} from '@/lib/server/session';

export const dynamic = 'force-dynamic';

/**
 * Same-origin gateway between the browser and NestJS. It attaches the Authorization header from the
 * HttpOnly cookie, rotates expired tokens transparently, and enforces a same-origin check on
 * state-changing requests. NestJS still performs all authorisation.
 */

// Handled by dedicated cookie-aware routes or never meant for browsers.
const BLOCKED = [
  /^(api\/v1\/)?auth\/(login|register|refresh|logout|devices)(\/|$)/,
  /^(api\/v1\/)?finance\/payments\/webhooks(\/|$)/
];
const SAFE_METHODS = new Set(['GET', 'HEAD', 'OPTIONS']);
const FORWARD_REQUEST_HEADERS = ['content-type', 'accept', 'idempotency-key', 'x-request-id'];
const FORWARD_RESPONSE_HEADERS = ['content-type', 'content-disposition', 'x-request-id', 'retry-after'];

async function handle(req: NextRequest, ctx: { params: Promise<{ path: string[] }> }) {
  const { path: segments } = await ctx.params;
  const path = (segments || []).map(encodeURIComponent).join('/');
  if (!path || BLOCKED.some((re) => re.test(path)) || path.includes('..')) {
    return NextResponse.json({ message: 'Not found' }, { status: 404 });
  }
  if (!SAFE_METHODS.has(req.method) && !isSameOrigin(req)) {
    return NextResponse.json({ message: 'Cross-site request blocked.' }, { status: 403 });
  }

  const target = `${apiInternalBase()}/${path}${req.nextUrl.search}`;
  const body = SAFE_METHODS.has(req.method) ? undefined : await req.arrayBuffer();

  let access = req.cookies.get(ACCESS_COOKIE)?.value;
  const refresh = req.cookies.get(REFRESH_COOKIE)?.value;
  let rotated: ApiSession | null = null;

  if (!access && refresh) {
    rotated = await refreshSession(refresh);
    access = rotated?.token;
  }

  const send = (token?: string) => {
    const headers = new Headers();
    for (const h of FORWARD_REQUEST_HEADERS) {
      const v = req.headers.get(h);
      if (v) headers.set(h, v);
    }
    const ip = req.headers.get('x-forwarded-for');
    if (ip) headers.set('x-forwarded-for', ip);
    if (token) headers.set('authorization', `Bearer ${token}`);
    return fetch(target, { method: req.method, headers, body, cache: 'no-store', redirect: 'manual' });
  };

  let upstream = await send(access).catch(() => null);
  if (!upstream) return NextResponse.json({ message: 'Service unavailable' }, { status: 502 });

  // Access token rejected (expired mid-flight, or revoked): try one rotation, then replay.
  let sessionDead = false;
  if (upstream.status === 401 && access && refresh && !rotated) {
    rotated = await refreshSession(refresh);
    if (rotated) {
      upstream = (await send(rotated.token).catch(() => null)) || upstream;
    } else {
      sessionDead = true;
    }
  } else if (upstream.status === 401 && access && !refresh) {
    sessionDead = true;
  }

  // A 204 (or 205/304) has no body, and constructing a response with one is an error.
  const noBody = [204, 205, 304].includes(upstream.status);
  const res = new NextResponse(noBody ? null : await upstream.arrayBuffer(), { status: upstream.status });
  for (const h of FORWARD_RESPONSE_HEADERS) {
    const v = upstream.headers.get(h);
    if (v) res.headers.set(h, v);
  }
  res.headers.set('cache-control', 'no-store');

  if (rotated) setSessionCookies(res, rotated);
  else if (sessionDead && (req.cookies.has(ACCESS_COOKIE) || req.cookies.has(REFRESH_COOKIE))) {
    clearSessionCookies(res);
  }
  return res;
}

export { handle as GET, handle as POST, handle as PUT, handle as PATCH, handle as DELETE };
