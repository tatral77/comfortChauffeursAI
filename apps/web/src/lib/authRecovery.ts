/** Password reset and email verification, called through the same-origin gateway (no sign-in needed). */

export const PASSWORD_MIN_LENGTH = 10;

async function post(path: string, payload: unknown, fallback: string) {
  let res: Response;
  try {
    res = await fetch(`/api/proxy/${path}`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload)
    });
  } catch {
    throw new Error('Could not reach the server. Check your connection and try again.');
  }
  const body = await res.json().catch(() => ({}));
  if (!res.ok) {
    if (res.status === 429) throw new Error('Too many attempts. Please wait a while and try again.');
    const msg = body?.error?.message ?? body?.message;
    throw new Error(Array.isArray(msg) ? msg.join(', ') : msg || fallback);
  }
  return body;
}

export const requestPasswordReset = (email: string) =>
  post('auth/password/forgot', { email: email.trim() }, 'Could not send the reset link. Please try again.');

export const resetPassword = (token: string, password: string) =>
  post('auth/password/reset', { token, password }, 'Could not reset the password.');

export const verifyEmail = (token: string) => post('auth/email/verify', { token }, 'Could not verify the email address.');

export const requestMagicLink = (email: string) =>
  post('auth/magic-link/request', { email: email.trim() }, 'Could not send the sign-in link. Please try again.');
