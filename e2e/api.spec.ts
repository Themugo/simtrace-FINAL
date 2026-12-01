import { test, expect } from '@playwright/test';

const API_BASE = process.env.API_BASE_URL || 'http://localhost:4000';
const testEmail = process.env.E2E_TEST_EMAIL;
const testPassword = process.env.E2E_TEST_PASSWORD;

test.describe('API integration acceptance', () => {
  // These run against a live backend (local `npm run dev` in backend/ or a deployed API).
  test.skip(!process.env.API_BASE_URL, 'Set API_BASE_URL to run API acceptance checks against a running backend');
  test('health endpoint responds', async ({ request }) => {
    const response = await request.get(`${API_BASE}/api/health`);
    expect(response.ok()).toBeTruthy();
    const data = await response.json();
    expect(data).toHaveProperty('status');
  });

  test('protected device API rejects unauthenticated requests', async ({ request }) => {
    const response = await request.get(`${API_BASE}/api/devices`);
    expect(response.status()).toBe(401);
  });

  test('verified test account can authenticate', async ({ request }) => {
    test.skip(!testEmail || !testPassword, 'Set E2E_TEST_EMAIL and E2E_TEST_PASSWORD for a dedicated verified account');
    const response = await request.post(`${API_BASE}/api/auth/login`, {
      data: { email: testEmail, password: testPassword },
    });
    expect(response.ok()).toBeTruthy();
    const data = await response.json();
    expect(data).toHaveProperty('token');
    expect(data.user).toHaveProperty('id');
  });
});
