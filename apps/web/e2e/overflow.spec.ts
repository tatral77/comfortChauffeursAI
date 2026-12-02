import { test, expect } from '@playwright/test';
import { CUSTOMER, WRITES_ALLOWED } from './helpers';

// Pages must never scroll sideways on a phone (WCAG 1.4.10 reflow).
const PUBLIC = ['/', '/our-fleet', '/our-fleet/mercedes-benz-v-class', '/airports/heathrow', '/services/hourly-hire', '/book', '/contact-us', '/auth/login', '/auth/register'];

async function offenders(page: import('@playwright/test').Page) {
  return page.evaluate(() => {
    const vw = document.documentElement.clientWidth;
    const out: string[] = [];
    document.querySelectorAll('body *').forEach((el) => {
      const r = (el as HTMLElement).getBoundingClientRect();
      if (r.width === 0 || r.right < 0) return; // collapsed or intentionally parked off-screen (sr-only, hidden thead)
      if (r.right <= vw + 1 && r.left >= -1) return;
      // ignore anything inside a fixed element or a horizontally scrollable/clipped container
      let p: HTMLElement | null = el as HTMLElement;
      while (p && p !== document.body) {
        const o = getComputedStyle(p);
        if (o.position === 'fixed' || /(auto|scroll|hidden|clip)/.test(o.overflowX)) return;
        p = p.parentElement;
      }
      out.push(`${el.tagName.toLowerCase()}.${(el as HTMLElement).className.toString().slice(0, 40)} ${Math.round(r.left)}..${Math.round(r.right)} (viewport ${vw})`);
    });
    return out.slice(0, 8);
  });
}

for (const path of PUBLIC) {
  test(`mobile: ${path} has no horizontal overflow`, async ({ page, isMobile }) => {
    test.skip(!isMobile, 'mobile only');
    await page.goto(path);
    await page.waitForLoadState('networkidle');
    expect(await offenders(page)).toEqual([]);
  });
}

test('mobile: signed-in customer dashboard has no horizontal overflow', async ({ page, isMobile }) => {
  test.skip(!isMobile || !WRITES_ALLOWED, 'mobile + E2E_ALLOW_WRITES only');
  await page.goto('/auth/login');
  await page.getByLabel(/email/i).fill(CUSTOMER.email);
  await page.getByLabel(/password/i).fill(CUSTOMER.password);
  await page.getByRole('button', { name: /sign in|log in|login/i }).click();
  await expect(page).toHaveURL(/\/customer\/dashboard/);
  await page.waitForLoadState('networkidle');
  expect(await offenders(page)).toEqual([]);
});
