import fs from "node:fs";
import path from "node:path";

const root = process.cwd();
const finance = fs.readFileSync(path.join(root, "backend/src/commercial/finance.ts"), "utf8");
const metrics = fs.readFileSync(path.join(root, "backend/src/commercial/financeMetrics.ts"), "utf8");
const test = fs.readFileSync(path.join(root, "backend/__tests__/commercial-finance-metrics.test.ts"), "utf8");
const checks = [
  {
    name: "finance summary invoice count is derived from the scoped invoice aggregate",
    ok: /invoiceCount:\s*countFinanceRows\(invoices\.rows,\s*currency,\s*["']invoice_count["']\)/.test(finance),
  },
  {
    name: "finance aggregate helper filters by currency and rejects invalid counts",
    ok: /row\.currency/.test(metrics) && /Number\.isFinite\(value\)/.test(metrics) && /value < 0/.test(metrics),
  },
  {
    name: "finance regression tests cover multiple currencies and invalid aggregate values",
    ok: /matching currency/.test(test) && /rejects invalid or negative/.test(test),
  },
  {
    name: "undefined singular invoice reference is not present in finance summary",
    ok: !/invoice\?\.invoice_count/.test(finance),
  },
];
const failed = checks.filter((item) => !item.ok);
console.log(JSON.stringify({ checks: checks.map((item) => ({ name: item.name, status: item.ok ? "PASS" : "FAIL" })), passed: checks.length - failed.length, failed: failed.length, status: failed.length ? "FAIL" : "PASS" }, null, 2));
if (failed.length) process.exitCode = 1;
