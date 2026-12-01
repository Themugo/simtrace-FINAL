/**
 * Browser journey: web consumer enrollment → device security dashboard → admin oversight,
 * plus responsive checks at 320/360/390/430/768/1280 px.
 *
 * REAL: production Vite build of the web app, real Chrome, real WebCrypto keys, real
 * enrollment routers and services.
 * MOCKED: backend persistence (in-memory) and authentication (fixed test bearer tokens)
 * via backend/__tests__/enrollment/browser-journey-server.ts. This is NOT a test against a
 * deployed environment or MongoDB.
 *
 *   node scripts/e2e/device-enrollment-browser-journey.mjs
 */
import { spawn, execFileSync } from "node:child_process";
import { mkdirSync, writeFileSync } from "node:fs";
import path from "node:path";
import { chromium } from "playwright-core";

const root = path.resolve(".");
const out = path.join(root, "reports/device-enrollment");
mkdirSync(path.join(out, "screens"), { recursive: true });
const API = "http://127.0.0.1:4100";
const WEB = "http://127.0.0.1:4173";
const results = [];
const record = (name, ok, detail = "") => { results.push({ name, ok, detail }); console.log(`${ok ? "PASS" : "FAIL"} ${name}${detail ? ` — ${detail}` : ""}`); };
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

async function waitFor(url, tries = 60) {
  for (let i = 0; i < tries; i += 1) { try { const r = await fetch(url); if (r.status < 500) return; } catch { /* retry */ } await sleep(500); }
  throw new Error(`Timed out waiting for ${url}`);
}

execFileSync("npx", ["vite", "build", "--outDir", "dist-journey", "--emptyOutDir"], { stdio: "inherit", env: { ...process.env, VITE_API_URL: API } });
const api = spawn("npx", ["tsx", "__tests__/enrollment/browser-journey-server.ts", "--port", "4100", "--origin", WEB], { cwd: path.join(root, "backend"), stdio: "inherit" });
const web = spawn("npx", ["vite", "preview", "--outDir", "dist-journey", "--port", "4173", "--host", "127.0.0.1", "--strictPort"], { stdio: "inherit" });
let browser;
let page;
try {
  await waitFor(`${API}/api/auth/me`);
  await waitFor(WEB);
  browser = await chromium.launch({ executablePath: process.env.CHROME_PATH || "/usr/bin/google-chrome", headless: true, args: ["--no-sandbox"] });
  const context = await browser.newContext({ viewport: { width: 390, height: 844 } });
  page = await context.newPage();
  const consoleErrors = [];
  page.on("pageerror", (e) => consoleErrors.push(String(e)));
  await page.goto(WEB);
  await page.evaluate(() => localStorage.setItem("simtrace_token", "journey-user-token"));

  // ── Consumer enrollment ─────────────────────────────────────────────────
  await page.goto(`${WEB}/devices/enroll`);
  await page.getByRole("button", { name: "Continue" }).click();
  await page.getByRole("button", { name: /Create installation key/ }).click();
  await page.getByText("Not available in web browsers.").first().waitFor({ timeout: 15000 });
  record("Installation key created in browser and registered (proof of possession)", true);
  const keyExtractable = await page.evaluate(async () => {
    const db = await new Promise((resolve) => { const r = indexedDB.open("simtrace-installation", 1); r.onsuccess = () => resolve(r.result); });
    const identity = await new Promise((resolve) => { const r = db.transaction("identities").objectStore("identities").getAll(); r.onsuccess = () => resolve(r.result[0]); });
    return identity.keyPair.privateKey.extractable;
  });
  record("Browser private key is non-extractable", keyExtractable === false);
  await page.getByRole("button", { name: "Continue" }).click();
  await page.getByLabel("Manufacturer").fill("Samsung");
  await page.getByLabel("Model").fill("Galaxy A55");
  await page.getByRole("button", { name: "Continue" }).click();
  await page.getByLabel("IMEI (15 digits)").fill("356938035643808");
  record("Invalid Luhn IMEI blocks submission client-side", await page.getByRole("button", { name: "Record IMEI" }).isDisabled());
  await page.getByLabel("IMEI (15 digits)").fill("356938035643809");
  await page.getByRole("button", { name: "Record IMEI" }).click();
  await page.getByText("Format validated — authoritative network verification unavailable.").first().waitFor({ timeout: 15000 });
  record("IMEI recorded with honest verification notice", true);
  await page.getByRole("button", { name: /Finish enrollment/ }).click();
  await page.getByText("8. Enrollment result").first().waitFor({ timeout: 15000 });
  const resultText = await page.locator(".simtrace-enrollment").innerText();
  record("Enrollment completed at server-computed L1 (web cannot attest)", /level L1/.test(resultText) && /Not available in web browsers|not available on this platform/i.test(resultText));
  record("Raw IMEI never rendered", !resultText.includes("356938035643809"));
  record("No 'fully protected' claim", !/fully protected/i.test(resultText));
  await page.screenshot({ path: path.join(out, "screens/enroll-result-390.png"), fullPage: true });

  // ── Device security dashboard ───────────────────────────────────────────
  await page.goto(`${WEB}/devices/security`);
  await page.getByText("(this browser)").first().waitFor({ timeout: 15000 });
  await page.getByRole("button", { name: "Verify history integrity" }).click();
  await page.getByText(/none altered/).first().waitFor({ timeout: 10000 });
  record("Security dashboard shows this browser's installation and verifies the hash-chained history", true);
  const dashText = await page.locator(".simtrace-enrollment").innerText();
  record("Dashboard shows level, integrity and capability sections", /Protection level/.test(dashText) && /Platform integrity/.test(dashText) && /Capabilities & permissions/.test(dashText));

  // ── Responsive checks ───────────────────────────────────────────────────
  for (const width of [320, 360, 390, 430, 768, 1280]) {
    for (const route of ["/devices/security", "/devices/enroll"]) {
      await page.setViewportSize({ width, height: 900 });
      await page.goto(`${WEB}${route}`);
      await page.locator(".simtrace-enrollment").waitFor();
      await sleep(400);
      const metrics = await page.evaluate(() => {
        const main = document.querySelector(".simtrace-enrollment");
        // User-meaningful overflow: can the page itself be scrolled sideways? (Inner table scrollers are allowed.)
        window.scrollTo(10000, window.scrollY);
        const overflow = window.scrollX;
        window.scrollTo(0, window.scrollY);
        // Any fixed element sitting in the bottom 30% of the viewport (bottom nav bars, floating buttons).
        const fixedBottom = [...document.querySelectorAll("body *")].filter((el) => {
          const s = getComputedStyle(el); const r = el.getBoundingClientRect();
          return s.position === "fixed" && r.height > 0 && r.top > window.innerHeight * 0.7 && r.top < window.innerHeight;
        }).map((el) => Math.ceil(window.innerHeight - el.getBoundingClientRect().top));
        const padding = parseFloat(getComputedStyle(main).paddingBottom);
        return { overflow, fixedBottom, padding, offenders: [] };
      });
      const maxFixed = Math.max(0, ...metrics.fixedBottom);
      record(`Responsive ${route} @${width}px: no horizontal overflow`, metrics.overflow <= 1, `overflow=${metrics.overflow}px${metrics.offenders.length ? ` offenders=${metrics.offenders.join(", ")}` : ""}`);
      record(`Responsive ${route} @${width}px: bottom navigation cannot obscure content`, metrics.padding >= maxFixed, `fixed-bottom=${maxFixed}px, reserved=${metrics.padding}px`);
      await page.screenshot({ path: path.join(out, `screens/${route.slice(1).replace(/\//g, "-")}-${width}.png`), fullPage: false });
    }
  }

  // ── Super Admin oversight ───────────────────────────────────────────────
  await page.setViewportSize({ width: 1280, height: 900 });
  await page.evaluate(() => localStorage.setItem("simtrace_token", "journey-admin-token"));
  await page.goto(`${WEB}/admin/enrollment`);
  await page.getByText("Enrollment levels").first().waitFor({ timeout: 15000 });
  const adminText = await page.locator(".simtrace-enrollment").innerText();
  record("Admin oversight shows aggregates and unconfigured integrations honestly", /awaiting credentials/.test(adminText) && /not configured/.test(adminText));
  record("Admin oversight exposes no identifiers", !/356938|3809/.test(adminText));
  await page.screenshot({ path: path.join(out, "screens/admin-enrollment-1280.png"), fullPage: true });
  record("No uncaught page errors", consoleErrors.length === 0, consoleErrors.slice(0, 3).join(" | "));
} catch (error) {
  record("Journey completed without exceptions", false, String(error?.message || error));
  try {
    await page?.screenshot({ path: path.join(out, "screens/failure.png"), fullPage: true });
    console.log("PAGE TEXT AT FAILURE:\n", (await page?.locator("body").innerText())?.slice(0, 1500));
  } catch { /* diagnostics only */ }
} finally {
  await browser?.close();
  api.kill(); web.kill();
}
const failed = results.filter((r) => !r.ok).length;
writeFileSync(path.join(out, "browser-journey-results.json"), JSON.stringify({ ranAt: new Date().toISOString(), environment: "Chrome headless + Vite production build; MOCKED persistence and auth", passed: results.length - failed, failed, results }, null, 2));
console.log(`\nDevice enrollment browser journey: ${results.length - failed}/${results.length} passed.`);
process.exitCode = failed ? 1 : 0;
