import * as crypto from 'crypto';

const DEFAULT_SECRET = process.env.JWT_SECRET || 'comfort-chauffeurs-secret-key-london-2026';

export interface JwtPayload {
  sub: string;
  email: string;
  fullName: string;
  roles: string[];
  exp: number;
  iat: number;
}

export function signJwt(payload: Omit<JwtPayload, 'iat' | 'exp'>, expiresInSeconds = 86400): string {
  const secret = process.env.JWT_SECRET || DEFAULT_SECRET;
  const header = { alg: 'HS256', typ: 'JWT' };
  const now = Math.floor(Date.now() / 1000);

  const fullPayload: JwtPayload = {
    ...payload,
    iat: now,
    exp: now + expiresInSeconds
  };

  const b64Header = Buffer.from(JSON.stringify(header)).toString('base64url');
  const b64Payload = Buffer.from(JSON.stringify(fullPayload)).toString('base64url');
  const unsigned = `${b64Header}.${b64Payload}`;

  const signature = crypto.createHmac('sha256', secret).update(unsigned).digest('base64url');
  return `${unsigned}.${signature}`;
}

export function verifyJwt(token: string): JwtPayload | null {
  try {
    const secret = process.env.JWT_SECRET || DEFAULT_SECRET;
    const parts = token.split('.');
    if (parts.length !== 3) return null;

    const [b64Header, b64Payload, signature] = parts;
    const unsigned = `${b64Header}.${b64Payload}`;
    const expectedSig = crypto.createHmac('sha256', secret).update(unsigned).digest('base64url');

    if (signature !== expectedSig) {
      return null;
    }

    const payload: JwtPayload = JSON.parse(Buffer.from(b64Payload, 'base64url').toString('utf8'));
    const now = Math.floor(Date.now() / 1000);

    if (payload.exp && payload.exp < now) {
      return null; // Expired
    }

    return payload;
  } catch (err) {
    return null;
  }
}
