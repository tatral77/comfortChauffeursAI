import { NextRequest, NextResponse } from 'next/server';
import { apiInternalBase, isSameOrigin, setSessionCookies } from '@/lib/server/session';

export const dynamic = 'force-dynamic';

/** Registers through NestJS and stores the returned tokens in HttpOnly cookies. */
export async function POST(req: NextRequest) {
  if (!isSameOrigin(req)) return NextResponse.json({ message: 'Forbidden' }, { status: 403 });

  const upstream = await fetch(`${apiInternalBase()}/api/v1/auth/register`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      'X-Forwarded-For': req.headers.get('x-forwarded-for') || ''
    },
    body: await req.text(),
    cache: 'no-store'
  }).catch(() => null);

  if (!upstream) return NextResponse.json({ message: 'Service unavailable' }, { status: 502 });
  const data = await upstream.json().catch(() => ({}));
  if (!upstream.ok) return NextResponse.json(data, { status: upstream.status });

  const res = NextResponse.json({ user: data.user });
  setSessionCookies(res, data);
  return res;
}
