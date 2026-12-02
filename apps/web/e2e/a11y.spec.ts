import { test, expect } from '@playwright/test';
import AxeBuilder from '@axe-core/playwright';

// WCAG 2.1 A/AA automated checks. Fails on serious and critical findings.
const PAGES = [
  '/', '/our-fleet', '/our-fleet/mercedes-benz-v-class', '/airports/heathrow', '/services/hourly-hire',
  '/book', '/contact-us', '/auth/login', '/terms', '/privacy', '/this-page-does-not-exist'
];

for (const path of PAGES) {
  test(`axe: ${path} has no serious or critical WCAG A/AA violations`, async ({ page }) => {
    await page.goto(path);
    await page.waitForLoadState('networkidle');
    const results = await new AxeBuilder({ page }).withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa']).analyze();
    const bad = results.violations.filter((v) => ['serious', 'critical'].includes(v.impact || ''));
    const summary = bad
      .map((v) => `${v.id} (${v.impact}): ${v.nodes.length} node(s), e.g. ${v.nodes[0]?.target?.join(' ')}`)
      .join('\n');
    expect(bad, summary).toEqual([]);
  });
}
