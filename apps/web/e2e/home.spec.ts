import { test, expect } from '@playwright/test';

test('quick-quote hands journey details to the booking form (not via the URL)', async ({ page }) => {
  await page.goto('/');
  await page.getByRole('tab', { name: 'Point to point' }).click();
  await page.locator('#qq-pickup').fill('10 Downing Street, London SW1A 2AA');
  await page.locator('#qq-dropoff').fill('Heathrow Terminal 5');
  const d = new Date(Date.now() + 3 * 86400000);
  const p = (n: number) => String(n).padStart(2, '0');
  await page.locator('#qq-when').fill(`${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}T14:30`);
  await page.getByRole('button', { name: /Continue to booking/ }).click();

  await expect(page).toHaveURL(/\/book$/);
  expect(page.url()).not.toContain('Downing');
  await expect(page.locator('#pickupAddress')).toHaveValue('10 Downing Street, London SW1A 2AA');
  await expect(page.locator('#dropoffAddress')).toHaveValue('Heathrow Terminal 5');
  await expect(page.locator('#pickupDateTime')).toHaveValue(/T14:30$/);
  // hand-off data is consumed once
  expect(await page.evaluate(() => sessionStorage.getItem('cc_quote_prefill'))).toBeNull();
});

test('price guide links preselect the vehicle on /book', async ({ page }) => {
  await page.goto('/');
  await page.locator('#rates').getByRole('link', { name: /Book .*V-Class/ }).click();
  await expect(page).toHaveURL(/\/book\?vehicle=mercedes-benz-v-class/);
});

test('FAQ accordion opens and closes', async ({ page }) => {
  await page.goto('/#faq');
  const first = page.locator('details.faq-item').first();
  await first.locator('summary').click();
  await expect(first).toHaveAttribute('open', '');
  await first.locator('summary').click();
  await expect(first).not.toHaveAttribute('open', '');
});

test('desktop: Services dropdown is reachable by keyboard', async ({ page, isMobile }) => {
  test.skip(!!isMobile, 'desktop navigation only');
  await page.goto('/about-us');
  await page.getByRole('link', { name: 'Services' }).first().focus();
  await expect(page.getByRole('link', { name: 'Hourly Hire' }).first()).toBeVisible();
});

test('mobile: sticky Call / Book bar is shown and the page does not scroll sideways', async ({ page, isMobile }) => {
  test.skip(!isMobile, 'mobile only');
  await page.goto('/');
  const bar = page.getByRole('navigation', { name: 'Quick contact' });
  await expect(bar).toBeVisible();
  await expect(bar.getByRole('link', { name: 'Call' })).toHaveAttribute('href', /^tel:/);
  await expect(bar.getByRole('link', { name: 'Book now' })).toBeVisible();
  const overflow = await page.evaluate(() => document.documentElement.scrollWidth > window.innerWidth);
  expect(overflow).toBe(false);
});
