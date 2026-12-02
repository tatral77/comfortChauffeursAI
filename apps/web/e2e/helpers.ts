import { test } from '@playwright/test';

export const WRITES_ALLOWED = process.env.E2E_ALLOW_WRITES === 'true';

/** Call at the top of specs that create bookings, enquiries or sessions. */
export function requireWrites() {
  test.skip(!WRITES_ALLOWED, 'Set E2E_ALLOW_WRITES=true (non-production database only) to run write specs.');
}

export const CUSTOMER = { email: 'customer1@example.com', password: 'ComfortChauffeur2026!' };
