import { NextRequest, NextResponse } from 'next/server';
import { apiInternalBase, isSameOrigin, setSessionCookies } from '@/lib/server/session';

export const dynamic = 'force-dynamic';

/**
 * Confirms an email address. When the link was for an account a booking created, the API also returns a session:
 * it is stored in the HttpOnly cookies so the customer lands in their portal signed in.
 */
export async function POST(req: NextRequest) {
  if (!isSameOrigin(req)) return NextResponse.json({ message: 'Forbidden' }, { status: 403 });

  const upstream = await fetch(`${apiInternalBase()}/api/v1/auth/email/verify`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', 'X-Forwarded-For': req.headers.get('x-forwarded-for') || '' },
    body: await req.text(),
    cache: 'no-store'
  }).catch(() => null);

  if (!upstream) return NextResponse.json({ message: 'Service unavailable' }, { status: 502 });
  const data = await upstream.json().catch(() => ({}));
  if (!upstream.ok) return NextResponse.json(data, { status: upstream.status });

  if (data.activated && data.token) {
    const res = NextResponse.json({ success: true, activated: true, user: data.user });
    setSessionCookies(res, data);
    return res;
  }
  return NextResponse.json({ success: true, activated: false });
}
