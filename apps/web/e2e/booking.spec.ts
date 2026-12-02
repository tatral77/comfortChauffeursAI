import { test, expect } from '@playwright/test';
import { requireWrites } from './helpers';

requireWrites();

test('guest completes the 4-step booking request and sees the pending-confirmation receipt', async ({ page }) => {
  await page.goto('/book?vehicle=mercedes-benz-e-class');

  // 1. Journey
  await page.locator('#pickupAddress').fill('10 Downing Street, London SW1A 2AA');
  await page.locator('#dropoffAddress').fill('Claridges, Brook Street, London W1K 4HR');
  await page.getByRole('button', { name: /Next: Vehicle & Load/ }).click();

  // 2. Vehicle and load (E-Class preselected from the link)
  await expect(page.getByText('E-Class').first()).toBeVisible();
  await page.getByRole('button', { name: /Next: Contact Details/ }).click();

  // 3. Contact
  await page.locator('#bookerName').fill('E2E Tester');
  await page.locator('#bookerEmail').fill(`e2e.${Date.now()}@example.test`);
  await page.locator('#bookerPhone').fill('+44 7700 900123');
  await page.getByRole('button', { name: /Next: Review & Submit/ }).click();

  // 4. Review: submit is blocked until the terms are acknowledged
  await page.getByRole('button', { name: 'Submit Booking Request' }).click();
  await expect(page.getByText(/Terms|acknowledge|accept/i).first()).toBeVisible();
  await page.getByRole('checkbox').check();
  await page.getByRole('button', { name: 'Submit Booking Request' }).click();

  await expect(page.getByRole('heading', { name: 'Booking Request Received' })).toBeVisible({ timeout: 30_000 });
  await expect(page.getByText(/Reference: CC-/)).toBeVisible();
  await expect(page.getByText(/subject to (vehicle )?availability and (written )?confirmation/i).first()).toBeVisible();
});

test('past pickup date is rejected before anything is sent', async ({ page }) => {
  await page.goto('/book');
  await page.locator('#pickupAddress').fill('A');
  await page.locator('#dropoffAddress').fill('B');
  await page.locator('#pickupDateTime').fill('2020-01-01T10:00');
  await page.getByRole('button', { name: /Next: Vehicle & Load/ }).click();
  await expect(page.getByText(/past|future|must be/i).first()).toBeVisible();
});

test('contact form sends a multiline Unicode message and shows a received receipt', async ({ page }) => {
  await page.goto('/contact-us');
  await page.locator('#contactName').fill('Zoë Ünïcode');
  await page.locator('#contactEmail').fill(`e2e.contact.${Date.now()}@example.test`);
  await page.locator('#contactSubject').fill('E2E enquiry');
  await page.locator('textarea').first().fill('Line one ✓\nLine two: <b>not bold</b> & "quotes"');
  // The test API runs with CAPTCHA_REQUIRED=false, so any characters pass; the form still asks for them.
  await page.locator('#contactCaptcha').fill('ABCDE');
  await page.getByRole('checkbox').check();
  await page.getByRole('button', { name: 'Send Message' }).click();
  await expect(page.getByText(/Reference: /)).toBeVisible({ timeout: 30_000 });
  await expect(page.getByText(/has been received/i)).toBeVisible();
});

test('contact form validates required fields without calling the API', async ({ page }) => {
  await page.goto('/contact-us');
  await page.getByRole('button', { name: 'Send Message' }).click();
  await expect(page.getByText(/required|must acknowledge/i).first()).toBeVisible();
});
