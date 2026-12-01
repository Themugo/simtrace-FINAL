import { describe, expect, it } from "vitest";
import { countFinanceRows } from "../src/commercial/financeMetrics.js";

describe("commercial finance aggregate metrics", () => {
  it("counts invoice rows for the matching currency", () => {
    const rows = [
      { currency: "KES", invoice_count: 4 },
      { currency: "USD", invoice_count: 9 },
      { currency: "KES", invoice_count: "3" },
    ];
    expect(countFinanceRows(rows, "KES", "invoice_count")).toBe(7);
    expect(countFinanceRows(rows, "USD", "invoice_count")).toBe(9);
  });

  it("treats missing aggregate values as zero", () => {
    expect(countFinanceRows([{ currency: "KES" }], "KES", "invoice_count")).toBe(0);
  });

  it("rejects invalid or negative aggregate values", () => {
    expect(() => countFinanceRows([{ currency: "KES", invoice_count: "NaN" }], "KES", "invoice_count")).toThrow("INVALID_FINANCE_COUNT");
    expect(() => countFinanceRows([{ currency: "KES", invoice_count: -1 }], "KES", "invoice_count")).toThrow("INVALID_FINANCE_COUNT");
  });
});
