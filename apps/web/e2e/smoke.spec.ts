import { test, expect } from '@playwright/test';

const PAGES = [
  '/', '/about-us', '/services', '/services/airport-transfers', '/services/business-travel',
  '/services/weddings', '/services/events', '/services/hourly-hire', '/airports',
  '/airports/heathrow', '/airports/gatwick', '/airports/stansted', '/airports/luton',
  '/our-fleet', '/our-fleet/mercedes-benz-v-class', '/gallery', '/book', '/contact-us',
  '/terms', '/privacy', '/auth/login', '/auth/register', '/work-with-us'
];

for (const path of PAGES) {
  test(`public page ${path} renders with one H1 and no console errors`, async ({ page }) => {
    const errors: string[] = [];
    page.on('console', (m) => m.type() === 'error' && errors.push(m.text()));
    page.on('pageerror', (e) => errors.push(e.message));
    const res = await page.goto(path);
    expect(res?.status()).toBe(200);
    await expect(page.locator('h1')).toHaveCount(1);
    await expect(page).toHaveTitle(/Comfort Chauffeurs/);
    expect(errors, errors.join('\n')).toEqual([]);
  });
}

test('legacy URLs redirect permanently', async ({ request }) => {
  const r1 = await request.get('/contactus', { maxRedirects: 0 });
  expect([301, 308]).toContain(r1.status());
  expect(r1.headers()['location']).toContain('/contact-us');
  const r2 = await request.get('/rental/mercedes-benz-v-class', { maxRedirects: 0 });
  expect([301, 308]).toContain(r2.status());
  expect(r2.headers()['location']).toContain('/our-fleet/mercedes-benz-v-class');
});

test('unknown route shows the branded 404 page', async ({ page }) => {
  const res = await page.goto('/this-page-does-not-exist');
  expect(res?.status()).toBe(404);
  await expect(page.getByRole('heading', { level: 1 })).toContainText('lead anywhere');
  await expect(page.getByRole('link', { name: 'Back to home' })).toBeVisible();
});

test('robots, sitemap and security headers', async ({ request }) => {
  expect((await request.get('/robots.txt')).status()).toBe(200);
  const sm = await request.get('/sitemap.xml');
  expect(sm.status()).toBe(200);
  expect(await sm.text()).toContain('/airports/heathrow');
  const home = await request.get('/');
  const h = home.headers();
  expect(h['content-security-policy']).toContain("frame-ancestors 'none'");
  expect(h['x-content-type-options']).toBe('nosniff');
  expect(h['x-frame-options']).toBe('DENY');
  expect(h['x-powered-by']).toBeUndefined();
});

test('no request is made to third-party hosts (self-hosted fonts and images)', async ({ page, baseURL }) => {
  const external: string[] = [];
  const origin = new URL(baseURL as string).origin;
  page.on('request', (r) => {
    const u = new URL(r.url());
    if (u.protocol.startsWith('http') && u.origin !== origin) external.push(r.url());
  });
  await page.goto('/');
  await page.waitForLoadState('networkidle');
  expect(external).toEqual([]);
});
