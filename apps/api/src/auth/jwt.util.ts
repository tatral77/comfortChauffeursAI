import * as crypto from 'crypto';

export const JWT_ISSUER = 'comfort-chauffeurs-api';
export const JWT_AUDIENCE = 'comfort-chauffeurs-clients';

export interface JwtPayload {
  sub: string;
  email: string;
  fullName: string;
  roles: string[];
  /** token version; bumping profiles.token_version revokes every outstanding access token */
  tv: number;
  jti: string;
  iss: string;
  aud: string;
  exp: number;
  iat: number;
}

export function getAccessTtlSeconds(): number {
  const n = parseInt(process.env.JWT_ACCESS_TTL_SECONDS || '', 10);
  return Number.isFinite(n) && n >= 60 ? n : 1800;
}

/** There is deliberately NO default secret: an unset/short secret is a startup error. */
export function getJwtSecret(): string {
  const secret = process.env.JWT_SECRET;
  if (!secret || secret.length < 32) {
    throw new Error('JWT_SECRET must be set to a random value of at least 32 characters.');
  }
  return secret;
}

function sign(unsigned: string): string {
  return crypto.createHmac('sha256', getJwtSecret()).update(unsigned).digest('base64url');
}

export function signJwt(
  payload: Pick<JwtPayload, 'sub' | 'email' | 'fullName' | 'roles'> & { tv?: number },
  expiresInSeconds = getAccessTtlSeconds()
): string {
  const now = Math.floor(Date.now() / 1000);
  const full: JwtPayload = {
    sub: payload.sub,
    email: payload.email,
    fullName: payload.fullName,
    roles: payload.roles,
    tv: payload.tv ?? 0,
    jti: crypto.randomUUID(),
    iss: JWT_ISSUER,
    aud: JWT_AUDIENCE,
    iat: now,
    exp: now + expiresInSeconds
  };
  const b64Header = Buffer.from(JSON.stringify({ alg: 'HS256', typ: 'JWT' })).toString('base64url');
  const b64Payload = Buffer.from(JSON.stringify(full)).toString('base64url');
  const unsigned = `${b64Header}.${b64Payload}`;
  return `${unsigned}.${sign(unsigned)}`;
}

export function verifyJwt(token: string): JwtPayload | null {
  try {
    const parts = token.split('.');
    if (parts.length !== 3) return null;
    const [b64Header, b64Payload, signature] = parts;

    const header = JSON.parse(Buffer.from(b64Header, 'base64url').toString('utf8'));
    if (header.alg !== 'HS256' || header.typ !== 'JWT') return null; // blocks alg=none / confusion

    const expected = Buffer.from(sign(`${b64Header}.${b64Payload}`));
    const actual = Buffer.from(signature);
    if (expected.length !== actual.length || !crypto.timingSafeEqual(expected, actual)) return null;

    const payload: JwtPayload = JSON.parse(Buffer.from(b64Payload, 'base64url').toString('utf8'));
    const now = Math.floor(Date.now() / 1000);
    if (payload.iss !== JWT_ISSUER || payload.aud !== JWT_AUDIENCE) return null;
    if (!payload.exp || payload.exp < now) return null;
    if (!payload.sub) return null;
    return payload;
  } catch {
    return null;
  }
}
