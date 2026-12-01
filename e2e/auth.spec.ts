import { test, expect } from '@playwright/test';

const testEmail = process.env.E2E_TEST_EMAIL;
const testPassword = process.env.E2E_TEST_PASSWORD;

test.describe('Authentication and verification acceptance', () => {
  test('registration presents explicit phone/email verification choices without demo codes', async ({ page }) => {
    await page.goto('/register');
    await expect(page.getByRole('heading', { name: 'Create your account' })).toBeVisible();
    await expect(page.getByRole('button', { name: /Continue with SMS/i })).toBeVisible();
    await expect(page.getByRole('button', { name: /Continue with Email/i })).toBeVisible();
    await expect(page.getByText(/Demo OTP/i)).toHaveCount(0);
  });

  test('verified test account can log in through the web UI', async ({ page }) => {
    // Live acceptance check: needs a running backend and a dedicated verified account.
    test.skip(!testEmail || !testPassword || !process.env.API_BASE_URL, 'Set API_BASE_URL, E2E_TEST_EMAIL and E2E_TEST_PASSWORD to run against a live backend');
    await page.goto('/login');
    await page.locator('input[type="email"]').fill(testEmail!);
    await page.locator('input[type="password"]').fill(testPassword!);
    await page.locator('button[type="submit"]').click();
    await expect(page).toHaveURL(/\/(dashboard|devices)/);
  });

  test('invalid credentials are rejected', async ({ page }) => {
    // Without a live backend, answer with the backend's pinned 401 contract
    // (backend/__tests__/enterprise.test.ts) so the UI handling is still exercised.
    if (!process.env.API_BASE_URL) {
      await page.route('**/api/auth/login', (route) =>
        route.fulfill({ status: 401, contentType: 'application/json', body: JSON.stringify({ error: 'Invalid credentials' }) }));
    }
    await page.goto('/login');
    await page.locator('input[type="email"]').fill('invalid-e2e-user@example.invalid');
    await page.locator('input[type="password"]').fill('NotARealPassword-Invalid');
    await page.locator('button[type="submit"]').click();
    await expect(page.locator('text=/invalid credentials|verify your email|verify your mobile/i')).toBeVisible();
  });
});
