import { test, expect } from '@playwright/test';

const API_BASE = process.env.API_BASE_URL || 'http://localhost:4000';
const testEmail = process.env.E2E_TEST_EMAIL;
const testPassword = process.env.E2E_TEST_PASSWORD;

test.describe('API integration acceptance', () => {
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
    expect(testEmail, 'Set E2E_TEST_EMAIL to a dedicated verified test account').toBeTruthy();
    expect(testPassword, 'Set E2E_TEST_PASSWORD for the dedicated test account').toBeTruthy();
    const response = await request.post(`${API_BASE}/api/auth/login`, {
      data: { email: testEmail, password: testPassword },
    });
    expect(response.ok()).toBeTruthy();
    const data = await response.json();
    expect(data).toHaveProperty('token');
    expect(data.user).toHaveProperty('id');
  });
});
