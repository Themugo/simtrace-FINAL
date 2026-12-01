import { test, expect } from "@playwright/test";

const widths = [320, 360, 390, 430];
const routes = ["/", "/login", "/register", "/pricing", "/forgot-password", "/verify-email", "/reset-password", "/status", "/docs"];

test.describe("SIMTRACE responsive certification", () => {
  for (const width of widths) {
    test(`public journeys have no horizontal overflow at ${width}px`, async ({ page }) => {
      await page.setViewportSize({ width, height: 844 });
      for (const route of routes) {
        await page.goto(route);
        await expect(page.locator("body")).toBeVisible();
        const dimensions = await page.evaluate(() => ({
          viewport: document.documentElement.clientWidth,
          document: document.documentElement.scrollWidth,
          body: document.body.scrollWidth,
        }));
        expect(dimensions.document, `${route} document overflow at ${width}px`).toBeLessThanOrEqual(dimensions.viewport + 1);
        expect(dimensions.body, `${route} body overflow at ${width}px`).toBeLessThanOrEqual(dimensions.viewport + 1);
      }
    });
  }

  test("tablet and desktop layouts do not introduce horizontal overflow", async ({ page }) => {
    for (const viewport of [{ width: 768, height: 1024 }, { width: 1366, height: 900 }, { width: 1920, height: 1080 }]) {
      await page.setViewportSize(viewport);
      for (const route of ["/", "/login", "/pricing", "/docs"]) {
        await page.goto(route);
        const dimensions = await page.evaluate(() => ({
          viewport: document.documentElement.clientWidth,
          document: document.documentElement.scrollWidth,
        }));
        expect(dimensions.document, `${route} overflow at ${viewport.width}px`).toBeLessThanOrEqual(dimensions.viewport + 1);
      }
    }
  });
});
