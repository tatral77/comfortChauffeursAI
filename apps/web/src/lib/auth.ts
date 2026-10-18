import { UserProfile, AuthResponseDto } from '@comfort-chauffeurs/contracts';

const API_BASE =
  process.env.NEXT_PUBLIC_API_URL ||
  process.env.API_BASE_URL ||
  'http://localhost:4000';

const TOKEN_KEY = 'cc_auth_token';
const USER_KEY = 'cc_auth_user';

export function getStoredToken(): string | null {
  if (typeof window === 'undefined') return null;
  return localStorage.getItem(TOKEN_KEY);
}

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

export function setAuthSession(data: AuthResponseDto) {
  if (typeof window === 'undefined') return;
  localStorage.setItem(TOKEN_KEY, data.token);
  localStorage.setItem(USER_KEY, JSON.stringify(data.user));
  document.cookie = `${TOKEN_KEY}=${data.token}; path=/; max-age=86400; SameSite=Lax`;
}

export function clearAuthSession() {
  if (typeof window === 'undefined') return;
  localStorage.removeItem(TOKEN_KEY);
  localStorage.removeItem(USER_KEY);
  document.cookie = `${TOKEN_KEY}=; path=/; expires=Thu, 01 Jan 1970 00:00:00 GMT`;
}

export async function loginUser(email: string, password: string): Promise<AuthResponseDto> {
  const res = await fetch(`${API_BASE}/api/v1/auth/login`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ email, password })
  });

  const body = await res.json();
  if (!res.ok) {
    const errorMsg =
      body.error?.message ||
      (Array.isArray(body.message) ? body.message.join(', ') : body.message) ||
      'Invalid email or password.';
    throw new Error(errorMsg);
  }

  setAuthSession(body);
  return body;
}

export async function registerUser(
  email: string,
  password: string,
  fullName: string,
  phone?: string
): Promise<AuthResponseDto> {
  const res = await fetch(`${API_BASE}/api/v1/auth/register`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ email, password, fullName, phone })
  });

  const body = await res.json();
  if (!res.ok) {
    const errorMsg =
      body.error?.message ||
      (Array.isArray(body.message) ? body.message.join(', ') : body.message) ||
      'Registration failed.';
    throw new Error(errorMsg);
  }

  setAuthSession(body);
  return body;
}

export function authHeader(): Record<string, string> {
  const token = getStoredToken();
  if (!token) return {};
  return { Authorization: `Bearer ${token}` };
}
