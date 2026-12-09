import { UserProfile } from '@comfort-chauffeurs/contracts';

/**
 * Browser-side session helpers.
 *
 * Access and refresh tokens live in HttpOnly cookies managed by the Next.js server
 * (/api/auth/*, /api/proxy/*). JavaScript here NEVER sees a token. Only the non-sensitive user
 * profile is cached for rendering; it is a UX hint, and real protection is middleware.ts plus the API.
 */
const USER_KEY = 'cc_auth_user';

export function getStoredUser(): UserProfile | null {
  if (typeof window === 'undefined') return null;
  const raw = localStorage.getItem(USER_KEY);
  if (!raw) return null;
  try {
    return JSON.parse(raw);
  } catch {
    return null;
  }
}

function storeUser(user: UserProfile | null) {
  if (typeof window === 'undefined') return;
  try {
    if (user) localStorage.setItem(USER_KEY, JSON.stringify(user));
    else localStorage.removeItem(USER_KEY);
  } catch {
    /* storage unavailable (private mode): the cookie session still works */
  }
  // Lets the header (and anything else) react to sign-in and sign-out in this tab.
  window.dispatchEvent(new Event('cc-auth-change'));
}

/** Removes any token a pre-cookie version of the site left in this browser. */
export function purgeLegacyTokens() {
  if (typeof window === 'undefined') return;
  try {
    localStorage.removeItem('cc_auth_token');
    localStorage.removeItem('cc_refresh_token');
    sessionStorage.removeItem('cc_auth_token');
    document.cookie = 'cc_auth_token=; path=/; expires=Thu, 01 Jan 1970 00:00:00 GMT';
  } catch {
    /* ignore */
  }
}

/** Cookie-based sessions: nothing to attach. Kept so existing call sites stay unchanged. */
export function getStoredToken(): string | null {
  return null;
}

export function authHeader(): Record<string, string> {
  return {};
}

/** Revokes the session on the server (all devices) and clears cookies and the cached profile. */
export function clearAuthSession() {
  storeUser(null);
  purgeLegacyTokens();
  if (typeof window === 'undefined') return;
  fetch('/api/auth/logout', { method: 'POST', keepalive: true }).catch(() => undefined);
}

function errorMessage(body: any, fallback: string): string {
  return (
    body?.error?.message ||
    (Array.isArray(body?.error?.message) ? body.error.message.join(', ') : undefined) ||
    (Array.isArray(body?.message) ? body.message.join(', ') : body?.message) ||
    fallback
  );
}

async function postAuth(path: string, payload: unknown, fallback: string): Promise<{ user: UserProfile }> {
  const res = await fetch(path, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload)
  });
  const body = await res.json().catch(() => ({}));
  if (!res.ok) {
    const msg = body?.error?.message;
    throw new Error(Array.isArray(msg) ? msg.join(', ') : errorMessage(body, fallback));
  }
  storeUser(body.user);
  purgeLegacyTokens();
  return body;
}

export function loginUser(email: string, password: string) {
  return postAuth('/api/auth/login', { email, password }, 'Invalid email or password.');
}

/** Signs in with the single-use link emailed by "Email me a sign-in link". */
export function signInWithMagicLink(token: string) {
  return postAuth('/api/auth/magic-verify', { token }, 'This sign-in link is invalid or has expired.');
}

/** Confirms the email from the link. For an account a booking created, this also signs the customer in. */
export async function confirmEmailAndSignIn(token: string): Promise<{ activated: boolean; user?: UserProfile }> {
  const res = await fetch('/api/auth/verify-email', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ token })
  });
  const body = await res.json().catch(() => ({}));
  if (!res.ok) {
    if (res.status === 429) throw new Error('Too many attempts. Please wait a while and try again.');
    const msg = body?.error?.message ?? body?.message;
    throw new Error(Array.isArray(msg) ? msg.join(', ') : msg || 'Could not verify the email address.');
  }
  if (body.activated && body.user) {
    storeUser(body.user);
    purgeLegacyTokens();
    return { activated: true, user: body.user };
  }
  return { activated: false };
}

export function registerUser(email: string, password: string, fullName: string, phone?: string) {
  return postAuth('/api/auth/register', { email, password, fullName, phone }, 'Registration failed.');
}

/** Asks the server whether the cookie session is still valid (rotating it if needed). */
export async function syncSession(): Promise<UserProfile | null> {
  try {
    const res = await fetch('/api/auth/session?quiet=1', { cache: 'no-store' });
    if (!res.ok) {
      storeUser(null);
      return null;
    }
    const { user } = await res.json();
    storeUser(user || null);
    return user || null;
  } catch {
    return getStoredUser(); // offline: keep what we have
  }
}
