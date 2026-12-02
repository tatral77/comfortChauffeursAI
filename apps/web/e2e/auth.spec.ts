import { test, expect, Page } from '@playwright/test';
import { CUSTOMER, WRITES_ALLOWED } from './helpers';

async function signIn(page: Page, email: string, password: string) {
  await page.goto('/auth/login');
  await page.getByLabel(/email/i).fill(email);
  await page.getByLabel(/password/i).fill(password);
  await page.getByRole('button', { name: /sign in|log in|login/i }).click();
}

test('anonymous visitors are redirected from portals to login, keeping a safe next', async ({ page }) => {
  await page.goto('/customer/dashboard');
  await expect(page).toHaveURL(/\/auth\/login\?next=%2Fcustomer%2Fdashboard/);
  await page.goto('/admin/dashboard');
  await expect(page).toHaveURL(/\/auth\/login/);
});

test.describe('signed-in flows (write)', () => {
  test.skip(!WRITES_ALLOWED, 'Set E2E_ALLOW_WRITES=true (non-production database only).');

  test('login sets HttpOnly cookies that JavaScript cannot read, then lands on the portal', async ({ page, context }) => {
    await signIn(page, CUSTOMER.email, CUSTOMER.password);
    await expect(page).toHaveURL(/\/customer\/dashboard/);

    const cookies = await context.cookies();
    expect(cookies.find((c) => c.name === 'cc_at')?.httpOnly).toBe(true);
    expect(cookies.find((c) => c.name === 'cc_rt')?.httpOnly).toBe(true);
    expect(await page.evaluate(() => document.cookie)).not.toMatch(/cc_at|cc_rt/);
    expect(await page.evaluate(() => JSON.stringify({ ...localStorage }))).not.toMatch(/eyJ/); // no JWT in storage
  });

  test('a customer cannot open the admin console, and logout ends the session', async ({ page }) => {
    await signIn(page, CUSTOMER.email, CUSTOMER.password);
    await expect(page).toHaveURL(/\/customer\/dashboard/);

    await page.goto('/admin/dashboard');
    await expect(page).toHaveURL(/\/customer\/dashboard/);

    await page.getByRole('button', { name: /sign out|log ?out/i }).first().click();
    await expect(page).toHaveURL(/\/auth\/login/);
    await page.goto('/customer/dashboard');
    await expect(page).toHaveURL(/\/auth\/login/);
  });

  test('wrong password shows an error and creates no session', async ({ page, context }) => {
    await signIn(page, CUSTOMER.email, 'definitely-wrong-password');
    await expect(page.getByText(/invalid|incorrect/i).first()).toBeVisible();
    expect((await context.cookies()).some((c) => c.name === 'cc_at')).toBe(false);
  });
});
