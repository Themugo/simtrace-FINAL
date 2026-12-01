import { test, expect } from '@playwright/test';

const testEmail = process.env.E2E_TEST_EMAIL;
const testPassword = process.env.E2E_TEST_PASSWORD;

test.describe('Authentication and verification acceptance', () => {
  test('registration presents explicit phone/email verification choices without demo codes', async ({ page }) => {
    await page.goto('/register');
    await expect(page.getByText('Create your account')).toBeVisible();
    await expect(page.getByRole('button', { name: /Continue with SMS/i })).toBeVisible();
    await expect(page.getByRole('button', { name: /Continue with Email/i })).toBeVisible();
    await expect(page.getByText(/Demo OTP/i)).toHaveCount(0);
  });

  test('verified test account can log in through the web UI', async ({ page }) => {
    expect(testEmail, 'Set E2E_TEST_EMAIL to a dedicated verified test account').toBeTruthy();
    expect(testPassword, 'Set E2E_TEST_PASSWORD for the dedicated test account').toBeTruthy();
    await page.goto('/login');
    await page.locator('input[type="email"]').fill(testEmail!);
    await page.locator('input[type="password"]').fill(testPassword!);
    await page.locator('button[type="submit"]').click();
    await expect(page).toHaveURL(/\/(dashboard|devices)/);
  });

  test('invalid credentials are rejected', async ({ page }) => {
    await page.goto('/login');
    await page.locator('input[type="email"]').fill('invalid-e2e-user@example.invalid');
    await page.locator('input[type="password"]').fill('NotARealPassword-Invalid');
    await page.locator('button[type="submit"]').click();
    await expect(page.locator('text=/invalid credentials|verify your email|verify your mobile/i')).toBeVisible();
  });
});
