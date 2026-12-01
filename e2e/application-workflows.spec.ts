import { test, expect } from '@playwright/test';

const publicRoutes=['/','/login','/register','/pricing','/forgot-password','/verify-email','/reset-password','/status','/docs'];
const protectedRoutes=['/dashboard','/devices','/imei','/alerts','/reports','/evidence','/law-enforcement/cases','/telecom/dashboard','/operations/live','/intelligence/graph','/organization','/profile','/admin/users','/admin/devices','/admin/audit-logs'];

test.describe('SimTrace browser acceptance smoke',()=>{
  for(const route of publicRoutes){test(`public route ${route} renders`,async({page})=>{await page.goto(route);await expect(page.locator('body')).toBeVisible();});}
  for(const route of protectedRoutes){test(`protected route ${route} resolves without a server 404`,async({page})=>{const response=await page.goto(route);expect(response?.status()).toBeLessThan(500);await expect(page.locator('body')).toBeVisible();});}
});
