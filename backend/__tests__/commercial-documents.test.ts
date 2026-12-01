import { describe, expect, it } from "vitest";
import { buildCommercialPdf } from "../src/commercial/invoiceDocuments.js";

describe("commercial financial PDF generation", () => {
  it("creates a valid PDF document with a cross-reference table", () => {
    const pdf=buildCommercialPdf(["SIMTRACE","INVOICE","Invoice number: ST-TEST-001","Total: KES 100.00"]);
    const text=pdf.toString("ascii");
    expect(text.startsWith("%PDF-1.4")).toBe(true);
    expect(text).toContain("/Type /Catalog");
    expect(text).toContain("xref");
    expect(text.endsWith("%%EOF")).toBe(true);
  });

  it("escapes PDF metacharacters and removes non-ASCII control characters", () => {
    const pdf=buildCommercialPdf(["Customer (Kenya) \\ invoice — approved"]);
    const text=pdf.toString("ascii");
    expect(text).toContain("Customer \\(Kenya\\) \\\\ invoice ? approved");
  });
});
