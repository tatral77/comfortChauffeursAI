import { NextRequest, NextResponse } from 'next/server';

/**
 * Server-side route protection for the portals. The session cookie is HttpOnly, so this is the
 * authoritative gate for pages (client layouts are only a UX convenience). Identity and roles are
 * verified by asking NestJS (/me), never by trusting an unverified token. NestJS still authorises
 * every API call.
 */
const ACCESS_COOKIE = 'cc_at';
const REFRESH_COOKIE = 'cc_rt';

const STAFF = ['admin', 'operations', 'dispatcher', 'finance', 'customer_support', 'content_editor'];

// Longest prefix first. `null` = any authenticated user.
const RULES: Array<{ prefix: string; roles: string[] | null }> = [
  { prefix: '/admin', roles: STAFF },
  { prefix: '/chauffeur', roles: ['company_chauffeur'] },
  { prefix: '/external-chauffeur', roles: ['external_chauffeur'] },
  {
    prefix: '/partner-company',
    roles: ['partner_company_coordinator', 'partner_company_finance', 'partner_company_driver']
  },
  { prefix: '/customer', roles: null }
];

function apiBase(): string {
  return (process.env.API_BASE_URL || process.env.NEXT_PUBLIC_API_URL || 'http://localhost:4000').replace(/\/$/, '');
}

function loginRedirect(req: NextRequest, clear = false) {
  const url = new URL('/auth/login', req.url);
  url.searchParams.set('next', req.nextUrl.pathname + req.nextUrl.search);
  const res = NextResponse.redirect(url);
  if (clear) {
    res.cookies.set(ACCESS_COOKIE, '', { path: '/', maxAge: 0 });
    res.cookies.set(REFRESH_COOKIE, '', { path: '/', maxAge: 0 });
  }
  return res;
}

function homeFor(roles: string[]): string {
  if (roles.includes('company_chauffeur')) return '/chauffeur/dashboard';
  if (roles.some((r) => STAFF.includes(r))) return '/admin/dashboard';
  if (roles.includes('external_chauffeur')) return '/external-chauffeur/dashboard';
  if (roles.some((r) => r.startsWith('partner_company'))) return '/partner-company/dashboard';
  return '/customer/dashboard';
}

export async function middleware(req: NextRequest) {
  const path = req.nextUrl.pathname;
  const rule = RULES.find((r) => path === r.prefix || path.startsWith(r.prefix + '/'));
  if (!rule) return NextResponse.next();

  const access = req.cookies.get(ACCESS_COOKIE)?.value;
  const refresh = req.cookies.get(REFRESH_COOKIE)?.value;

  if (!access) {
    if (!refresh) return loginRedirect(req);
    // Expired access cookie: rotate server-side, then come back.
    const restore = new URL('/api/auth/restore', req.url);
    restore.searchParams.set('next', path + req.nextUrl.search);
    return NextResponse.redirect(restore);
  }

  let roles: string[] | null = null;
  try {
    const me = await fetch(`${apiBase()}/api/v1/me`, {
      headers: { Authorization: `Bearer ${access}` },
      cache: 'no-store'
    });
    if (me.ok) roles = ((await me.json()).roles as string[]) || [];
    else if (me.status !== 401 && me.status !== 403) {
      // API unavailable: fail closed rather than serving a protected page unchecked.
      return new NextResponse('Service temporarily unavailable', { status: 503 });
    }
  } catch {
    return new NextResponse('Service temporarily unavailable', { status: 503 });
  }

  if (!roles) {
    // Token rejected (expired early, revoked by logout/password change, suspended account).
    if (refresh) {
      const restore = new URL('/api/auth/restore', req.url);
      restore.searchParams.set('next', path + req.nextUrl.search);
      return NextResponse.redirect(restore);
    }
    return loginRedirect(req, true);
  }

  if (rule.roles && !roles.some((r) => rule.roles!.includes(r))) {
    return NextResponse.redirect(new URL(homeFor(roles), req.url));
  }

  const res = NextResponse.next();
  res.headers.set('Cache-Control', 'private, no-store');
  res.headers.set('X-Robots-Tag', 'noindex, nofollow');
  return res;
}

export const config = {
  matcher: [
    '/admin/:path*',
    '/chauffeur/:path*',
    '/external-chauffeur/:path*',
    '/partner-company/:path*',
    '/customer/:path*'
  ]
};
