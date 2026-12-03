/** Fail fast on unsafe or missing configuration (called before the app is created). */
export function validateEnv(env: NodeJS.ProcessEnv = process.env): void {
  const errors: string[] = [];
  const isProd = env.NODE_ENV === 'production';

  if (!env.DATABASE_URL) errors.push('DATABASE_URL is required.');
  if (!env.JWT_SECRET || env.JWT_SECRET.length < 32) {
    errors.push('JWT_SECRET is required and must be at least 32 characters.');
  }

  // Links in emails (payment, password reset, quotes) are built from WEB_BASE_URL. If it was not set in production, use the first
  // allowed website address instead of falling back to localhost, which would put a dead link in every email.
  if (isProd && !env.WEB_BASE_URL && env.ALLOWED_ORIGINS) {
    const first = env.ALLOWED_ORIGINS.split(',').map((o) => o.trim()).find((o) => /^https:\/\//.test(o));
    if (first) env.WEB_BASE_URL = first.replace(/\/+$/, '');
  }

  if (isProd) {
    if (!env.ALLOWED_ORIGINS) errors.push('ALLOWED_ORIGINS is required in production.');
    if (env.EMAIL_TEST_MODE === 'true') errors.push('EMAIL_TEST_MODE must not be true in production.');
    if (env.THROTTLE_DISABLED === 'true') errors.push('THROTTLE_DISABLED must not be true in production.');
    if (env.DATABASE_SSL === 'false') errors.push('DATABASE_SSL=false is not allowed in production.');
    if ((env.EMAIL_PROVIDER || 'smtp').toLowerCase() === 'resend') {
      if (!env.RESEND_API_KEY) errors.push('RESEND_API_KEY is required in production when EMAIL_PROVIDER=resend.');
    } else if (!env.SMTP_HOST) errors.push('SMTP_HOST is required in production.');
    // Real card payments: the pretend payment provider never runs in production, so Stripe must be configured (see docs/stripe-setup.md).
    // PAYMENTS_DISABLED=true runs without card payments until Stripe keys exist.
    if (env.PAYMENTS_DISABLED !== 'true') {
    if (!env.STRIPE_SECRET_KEY) errors.push('STRIPE_SECRET_KEY is required in production (card payments).');
    if (!env.STRIPE_PUBLISHABLE_KEY) errors.push('STRIPE_PUBLISHABLE_KEY is required in production (the card form).');
    if (!env.STRIPE_WEBHOOK_SECRET) errors.push('STRIPE_WEBHOOK_SECRET is required in production (payment confirmations).');
    }
  }

  if (errors.length) {
    throw new Error(`Invalid configuration:\n - ${errors.join('\n - ')}`);
  }
}

export function getAllowedOrigins(env: NodeJS.ProcessEnv = process.env): string[] {
  const raw = env.ALLOWED_ORIGINS || 'http://localhost:3000,http://127.0.0.1:3000,http://localhost:8081';
  return raw
    .split(',')
    .map((o) => o.trim())
    .filter(Boolean);
}
