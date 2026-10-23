import { Injectable } from '@nestjs/common';
import { createHash, createHmac, randomBytes, timingSafeEqual } from 'crypto';
import * as svgCaptcha from 'svg-captcha';

const TTL_MS = 10 * 60 * 1000;
// Characters that look alike are never used.
const IGNORED = '0Oo1IilLB8S5Z2';

/**
 * A small self-hosted CAPTCHA for the public forms. The server draws five distorted characters as an outline-path SVG and hands out a signed,
 * expiring token that contains only a hash of the answer, so nothing is stored. Each token works once. Set CAPTCHA_REQUIRED=false
 * (automated tests only) to switch the check off.
 */
@Injectable()
export class CaptchaService {
  private readonly used = new Map<string, number>();
  private readonly secret = process.env.CAPTCHA_SECRET || process.env.JWT_SECRET || randomBytes(32).toString('hex');

  get required(): boolean {
    return process.env.CAPTCHA_REQUIRED !== 'false';
  }

  private sign(payload: string): string {
    return createHmac('sha256', this.secret).update(payload).digest('base64url');
  }

  private answerHash(answer: string, nonce: string): string {
    return createHash('sha256').update(`${this.secret}:${nonce}:${answer}`).digest('base64url');
  }

  private normalise(answer: string): string {
    return String(answer || '').trim().toUpperCase().replace(/\s+/g, '');
  }

  /** Builds a challenge. The answer is returned too so tests can solve it; the controller never sends it to the client. */
  create(): { token: string; svg: string; answer: string } {
    // svg-captcha draws each character as an outline path (not as text), so the characters cannot be read out of the SVG source.
    const drawn = svgCaptcha.create({ size: 5, ignoreChars: IGNORED, noise: 3, color: false, width: 190, height: 64, fontSize: 46 });
    const answer = this.normalise(drawn.text);
    const nonce = randomBytes(9).toString('base64url');
    const payload = Buffer.from(JSON.stringify({ n: nonce, e: Date.now() + TTL_MS, h: this.answerHash(answer, nonce) })).toString('base64url');
    return { token: `${payload}.${this.sign(payload)}`, svg: drawn.data.replace(/^(<svg[^>]*>)/, '$1<rect width="100%" height="100%" fill="#f6f1e4"/>'), answer };
  }

  issue(): { token: string; svg: string } {
    const { token, svg } = this.create();
    return { token, svg };
  }

  /** True only for an untampered, unexpired, never-used token with the right characters. The token is spent either way. */
  verify(token: string | undefined, answer: string | undefined): boolean {
    if (!token || !answer || typeof token !== 'string') return false;
    const [payload, sig] = token.split('.');
    if (!payload || !sig) return false;
    const expected = this.sign(payload);
    const a = Buffer.from(sig);
    const b = Buffer.from(expected);
    if (a.length !== b.length || !timingSafeEqual(a, b)) return false;
    let data: { n: string; e: number; h: string };
    try {
      data = JSON.parse(Buffer.from(payload, 'base64url').toString('utf8'));
    } catch {
      return false;
    }
    const now = Date.now();
    for (const [n, exp] of this.used) if (exp < now) this.used.delete(n);
    if (!data || typeof data.n !== 'string' || data.e < now || this.used.has(data.n)) return false;
    this.used.set(data.n, data.e);
    const given = this.answerHash(this.normalise(answer), data.n);
    const ga = Buffer.from(given);
    const gb = Buffer.from(data.h);
    return ga.length === gb.length && timingSafeEqual(ga, gb);
  }
}
