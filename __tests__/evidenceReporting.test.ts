import { describe, it, expect } from "vitest";
import { StorageService } from "../services/storage.service";
import { EvidenceService } from "../services/evidence.service";
import { ReportGeneratorService } from "../services/reportGenerator.service";

describe("Evidence storage and reporting safeguards", () => {
  it("computes accurate SHA-256 hashes for file data", () => {
    const content = Buffer.from("SimTrace Forensic Device Log Data 2026");
    const hash = StorageService.generateHash(content);
    expect(hash).toBeDefined();
    expect(hash.length).toBe(64); // SHA-256 hex length
    expect(StorageService.verifyFileHash(content, hash)).toBe(true);
  });

  it("fails closed when private evidence storage is not configured", async () => {
    await expect(StorageService.uploadFile("evidence.pdf", Buffer.from("evidence"), "application/pdf", "org-1"))
      .rejects.toMatchObject({ code: "EVIDENCE_STORAGE_UNAVAILABLE", statusCode: 503 });
    expect(EvidenceService.searchEvidence({ caseId: "CASE-102" })).toHaveLength(0);
  });

  it("creates investigation reports and generates watermarked dossiers", () => {
    const report = ReportGeneratorService.createReport({
      caseId: "CASE-102",
      createdBy: "Inspector Jane Doe",
      reportType: "FULL_INVESTIGATION",
      title: "Target IMEI SIM Swap Analysis",
      classification: "CONFIDENTIAL",
      content: "Found 8 SIM swaps within 48 hours.",
    });

    expect(report.version).toBe(1);
    expect(report.status).toBe("DRAFT");

    const pdfDossier = ReportGeneratorService.generatePdfDossier(report.id);
    expect(pdfDossier).toContain("SIMTRACE INVESTIGATION REPORT — DRAFT");
    expect(pdfDossier).toContain("CLASSIFICATION LEVEL: [ CONFIDENTIAL ]");
    expect(pdfDossier.toUpperCase()).toContain("TARGET IMEI SIM SWAP ANALYSIS");
    expect(pdfDossier).toContain("not digitally signed");

    const updatedReport = ReportGeneratorService.updateReportVersion({
      reportId: report.id,
      updatedBy: "Chief Supervisor",
      changes: "Approved and finalized for prosecutor submission.",
      status: "APPROVED",
    });

    expect(updatedReport?.version).toBe(2);
    expect(updatedReport?.status).toBe("APPROVED");
  });
});
