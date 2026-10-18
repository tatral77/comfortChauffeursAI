/** Fail fast on unsafe or missing configuration (called before the app is created). */
export function validateEnv(env: NodeJS.ProcessEnv = process.env): void {
  const errors: string[] = [];
  const isProd = env.NODE_ENV === 'production';

  if (!env.DATABASE_URL) errors.push('DATABASE_URL is required.');
  if (!env.JWT_SECRET || env.JWT_SECRET.length < 32) {
    errors.push('JWT_SECRET is required and must be at least 32 characters.');
  }

  if (isProd) {
    if (!env.ALLOWED_ORIGINS) errors.push('ALLOWED_ORIGINS is required in production.');
    if (env.EMAIL_TEST_MODE === 'true') errors.push('EMAIL_TEST_MODE must not be true in production.');
    if (env.THROTTLE_DISABLED === 'true') errors.push('THROTTLE_DISABLED must not be true in production.');
    if (env.DATABASE_SSL === 'false') errors.push('DATABASE_SSL=false is not allowed in production.');
    if (!env.SMTP_HOST) errors.push('SMTP_HOST is required in production.');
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
