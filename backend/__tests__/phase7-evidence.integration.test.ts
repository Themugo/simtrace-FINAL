import { afterAll, beforeAll, describe, expect, it } from "vitest";
import mongoose, { Types } from "mongoose";
import { createHash, randomUUID } from "node:crypto";
import { DeviceEvidence } from "../src/models/deviceEvidence.model.js";
import { EvidenceCustodyEvent } from "../src/models/evidenceCustodyEvent.model.js";
import { appendEvidenceCustodyEvent, verifyEvidenceCustody } from "../src/services/evidenceCustody.service.js";
import { evidenceStorage } from "../src/services/deviceEvidenceStorage.service.js";
import { malwareScanner } from "../src/services/deviceEvidenceScanning.service.js";

const mongoUri = process.env.PHASE7_TEST_MONGO_URI;
const providerReady = process.env.PHASE7_RUN_PROVIDER_TESTS === "true";
const createdEvidence: Types.ObjectId[] = [];

describe.skipIf(!mongoUri)("Phase 7 MongoDB replica-set custody integration", () => {
  beforeAll(async () => {
    await mongoose.connect(mongoUri!, { serverSelectionTimeoutMS: 8000 });
    const hello = await mongoose.connection.db!.admin().command({ hello: 1 });
    if (hello.setName !== "rs0" || !hello.isWritablePrimary) throw new Error("Phase 7 integration requires a writable rs0 MongoDB replica-set primary.");
    await DeviceEvidence.createIndexes(); await EvidenceCustodyEvent.createIndexes();
  });
  afterAll(async () => {
    if (createdEvidence.length) {
      await EvidenceCustodyEvent.deleteMany({ evidenceId: { $in: createdEvidence } });
      await DeviceEvidence.deleteMany({ _id: { $in: createdEvidence } });
    }
    await mongoose.disconnect();
  });
  it("serializes concurrent custody appends and verifies the resulting chain", async () => {
    const evidenceId = new Types.ObjectId(); createdEvidence.push(evidenceId);
    const deviceId = new Types.ObjectId();
    await DeviceEvidence.create({ _id: evidenceId, deviceId, submittedBy: new Types.ObjectId(), evidenceType: "other", provider: "integration-test", providerObjectKey: `test/${evidenceId}`, originalName: "test.pdf", mimeType: "application/pdf", sizeBytes: 1, sha256: "a".repeat(64), status: "quarantined", malwareScanStatus: "pending", custodySequence: 0, custodyHeadHash: "0".repeat(64) });
    const attempts = Array.from({ length: 5 }, (_, i) => appendEvidenceCustodyEvent({ evidenceId, deviceId, action: "VIEWED", actorId: `phase7-test-${i}`, actorRole: "test", authorizationBasis: "isolated integration test", fileSha256: "a".repeat(64) }));
    await Promise.all(attempts);
    const result = await verifyEvidenceCustody(evidenceId);
    expect(result.valid).toBe(true);
    expect(result.eventCount).toBe(5);
    expect(result.verifiedThroughSequence).toBe(5);
  });
});

describe.skipIf(!providerReady)("Phase 7 private storage and ClamAV provider integration", () => {
  it("stores and scans clean evidence without exposing public object access", async () => {
    const id = randomUUID();
    const bytes = Buffer.from("%PDF-1.7\nSIMTRACE clean evidence fixture");
    const digest = createHash("sha256").update(bytes).digest("hex");
    const intent = await evidenceStorage.createPrivateUpload({ deviceId: id, evidenceId: id, mimeType: "application/pdf", sizeBytes: bytes.length });
    const upload = await fetch(intent.uploadUrl, { method: "PUT", headers: intent.requiredHeaders, body: bytes });
    expect(upload.ok).toBe(true);
    const stored = await evidenceStorage.verifyPrivateObject({ objectKey: intent.objectKey, expectedSha256: digest, expectedSizeBytes: bytes.length, expectedMimeType: "application/pdf" });
    expect(stored.sha256).toBe(digest);
    const scan = await malwareScanner.scanPrivateObject({ provider: intent.provider, objectKey: intent.objectKey, sha256: digest });
    expect(scan.status).toBe("clean");
    await evidenceStorage.deletePrivateObject(intent.objectKey);
  });
  it("detects the safe EICAR test string and does not report it clean", async () => {
    const id = randomUUID();
    const bytes = Buffer.from("X5O!P%@AP[4\\PZX54(P^)7CC)7}$EICAR-STANDARD-ANTIVIRUS-TEST-FILE!$H+H*");
    const digest = createHash("sha256").update(bytes).digest("hex");
    const intent = await evidenceStorage.createPrivateUpload({ deviceId: id, evidenceId: id, mimeType: "application/pdf", sizeBytes: bytes.length });
    const upload = await fetch(intent.uploadUrl, { method: "PUT", headers: intent.requiredHeaders, body: bytes });
    expect(upload.ok).toBe(true);
    const scan = await malwareScanner.scanPrivateObject({ provider: intent.provider, objectKey: intent.objectKey, sha256: digest });
    expect(scan.status).toBe("infected");
    await evidenceStorage.deletePrivateObject(intent.objectKey);
  });
});
