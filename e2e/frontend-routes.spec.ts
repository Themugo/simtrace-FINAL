import { test, expect } from "@playwright/test";

const publicRoutes = ["/", "/login", "/register", "/pricing", "/docs"];

test.describe("Frontend route smoke tests", () => {
  for (const route of publicRoutes) {
    test(`${route} loads without a browser error`, async ({ page }) => {
      const errors: string[] = [];
      page.on("pageerror", (error) => errors.push(error.message));
      const response = await page.goto(route);
      expect(response?.ok()).toBeTruthy();
      await expect(page.locator("body")).toBeVisible();
      expect(errors).toEqual([]);
    });
  }
});
