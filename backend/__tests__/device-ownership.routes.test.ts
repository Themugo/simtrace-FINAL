import express from "express";
import request from "supertest";
import mongoose, { Types } from "mongoose";
import jwt from "jsonwebtoken";
import { MongoMemoryServer } from "mongodb-memory-server";
import { describe, it, expect, beforeAll, afterAll, beforeEach } from "vitest";
import deviceRoutes from "../src/routes/device.routes.js";
import { Device } from "../src/models/device.model.js";
import { DeviceOwnershipClaim } from "../src/models/deviceOwnershipClaim.model.js";
import { DeviceDispute } from "../src/models/deviceDispute.model.js";
import { DeviceEvidence } from "../src/models/deviceEvidence.model.js";
import { DeviceTransfer } from "../src/models/deviceTransfer.model.js";
import { AuditLog } from "../src/models/auditLog.model.js";
import { errorMiddleware } from "../src/middleware/error.middleware.js";
import { env } from "../src/config/environment.js";

describe("Phase 2 device ownership API", () => {
  let mongo: MongoMemoryServer;
  let app: express.Express;
  let ownerId: Types.ObjectId;
  let recipientId: Types.ObjectId;
  let adminId: Types.ObjectId;
  let ownerToken: string;
  let recipientToken: string;
  let adminToken: string;

  const tokenFor = (id: Types.ObjectId, role: string) =>
    jwt.sign({ id: id.toString(), role, tokenVersion: 0 }, env.JWT_SECRET, { expiresIn: "10m" });

  beforeAll(async () => {
    mongo = await MongoMemoryServer.create();
    await mongoose.connect(mongo.getUri());
    await Device.init();
    await DeviceOwnershipClaim.init();
    await DeviceDispute.init();
    await DeviceEvidence.init();
    await DeviceTransfer.init();
    ownerId = new Types.ObjectId();
    recipientId = new Types.ObjectId();
    adminId = new Types.ObjectId();
    await mongoose.connection.collection("users").insertMany([
      { _id: ownerId, name: "Owner", email: "owner@phase2.test", role: "user", tokenVersion: 0 },
      { _id: recipientId, name: "Recipient", email: "recipient@phase2.test", role: "user", tokenVersion: 0 },
      { _id: adminId, name: "Reviewer", email: "reviewer@phase2.test", role: "admin", tokenVersion: 0 },
    ]);
    ownerToken = tokenFor(ownerId, "user");
    recipientToken = tokenFor(recipientId, "user");
    adminToken = tokenFor(adminId, "admin");

    app = express();
    app.use(express.json());
    app.use("/api/devices", deviceRoutes);
    app.use(errorMiddleware);
  });

  beforeEach(async () => {
    await Device.deleteMany({});
    await DeviceOwnershipClaim.deleteMany({});
    await DeviceDispute.deleteMany({});
    await DeviceEvidence.deleteMany({});
    await DeviceTransfer.deleteMany({});
    await AuditLog.deleteMany({});
    await mongoose.connection.collection("organizationmembers").deleteMany({});
  });

  afterAll(async () => {
    await mongoose.disconnect();
    await mongo.stop();
  });

  it("registers a real persisted device as pending verification and never returns its raw IMEI", async () => {
    const response = await request(app)
      .post("/api/devices")
      .set("Authorization", `Bearer ${ownerToken}`)
      .send({ imei: "356938035643809", make: "Samsung", model: "Galaxy", category: "phone" });

    expect(response.status).toBe(201);
    expect(response.body.status).toBe("pending_verification");
    expect(response.body.ownershipVerificationStatus).toBe("not_submitted");
    expect(response.body.imei).toBe("•••••••••••3809");
    expect(JSON.stringify(response.body)).not.toContain("356938035643809");

    const persisted = await Device.findOne({ owner: ownerId }).select("+imei +imeiHash");
    expect(persisted?.imei).toBe("356938035643809");
    expect(persisted?.imeiHash).toMatch(/^[a-f0-9]{64}$/);
  });

  it("rejects duplicate identifiers without revealing another account", async () => {
    await Device.create({
      imei: "356938035643809",
      imeiHash: "a".repeat(64),
      owner: recipientId,
      status: "active",
      ownershipVerificationStatus: "verified",
    });

    const response = await request(app)
      .post("/api/devices")
      .set("Authorization", `Bearer ${ownerToken}`)
      .send({ imei: "356938035643809" });

    expect(response.status).toBe(409);
    expect(response.body.message).not.toContain(recipientId.toString());
  });

  it("prevents cross-account device reads", async () => {
    const device = await Device.create({
      imei: "356938035643809",
      imeiHash: "b".repeat(64),
      owner: ownerId,
      status: "pending_verification",
      ownershipVerificationStatus: "not_submitted",
    });

    const response = await request(app)
      .get(`/api/devices/${device._id}`)
      .set("Authorization", `Bearer ${recipientToken}`);

    expect(response.status).toBe(404);
  });

  it("keeps ownership verification pending until an authorized reviewer approves evidence", async () => {
    const registered = await request(app)
      .post("/api/devices")
      .set("Authorization", `Bearer ${ownerToken}`)
      .send({ imei: "356938035643809", make: "Apple", model: "iPhone" });
    const id = registered.body.id;

    const evidence = await DeviceEvidence.create({
      deviceId: new Types.ObjectId(id), submittedBy: ownerId, evidenceType: "purchase_receipt",
      provider: "test-private", providerObjectKey: "private/test/phase2-001",
      originalName: "receipt.pdf", mimeType: "application/pdf", sizeBytes: 2048,
      sha256: "b".repeat(64), status: "available", malwareScanStatus: "clean",
    });
    const submitted = await request(app)
      .post(`/api/devices/${id}/verification`)
      .set("Authorization", `Bearer ${ownerToken}`)
      .send({ method: "purchase_receipt", evidenceReference: "storage:receipt:phase2-001", evidenceIds: [String(evidence._id)] });

    expect(submitted.status).toBe(202);
    expect(submitted.body.ownershipVerificationStatus).toBe("pending_manual_review");

    const reviewed = await request(app)
      .patch(`/api/devices/${id}/verification/review`)
      .set("Authorization", `Bearer ${adminToken}`)
      .send({ decision: "verified", evidenceReviewed: true, reviewNote: "Receipt checked against submitted ownership evidence." });

    expect(reviewed.status).toBe(200);
    expect(reviewed.body.ownershipVerificationStatus).toBe("verified");
    expect(reviewed.body.status).toBe("active");
  });

  it("requires the recipient to accept a transfer before ownership changes", async () => {
    const device = await Device.create({
      imei: "356938035643809",
      imeiHash: "c".repeat(64),
      owner: ownerId,
      status: "active",
      ownershipVerificationStatus: "verified",
      ownershipVerifiedAt: new Date(),
    });

    const initiated = await request(app)
      .post(`/api/devices/${device._id}/transfers`)
      .set("Authorization", `Bearer ${ownerToken}`)
      .send({ toUserId: recipientId.toString(), transferType: "gift", termsAccepted: true });

    expect(initiated.status).toBe(202);
    expect(initiated.body.status).toBe("ownership_transfer_pending");

    const recipientList = await request(app)
      .get("/api/devices/transfers/pending")
      .set("Authorization", `Bearer ${recipientToken}`);
    expect(recipientList.status).toBe(200);
    expect(recipientList.body.some((item: any) => item.device.id === String(device._id))).toBe(true);

    const recipientDetail = await request(app)
      .get(`/api/devices/${device._id}`)
      .set("Authorization", `Bearer ${recipientToken}`);
    expect(recipientDetail.status).toBe(200);
    expect(recipientDetail.body.pendingTransfer.recipientActionRequired).toBe(true);

    const accepted = await request(app)
      .post(`/api/devices/${device._id}/transfers/accept`)
      .set("Authorization", `Bearer ${recipientToken}`)
      .send({});

    expect(accepted.status).toBe(200);
    expect(accepted.body.status).toBe("active");
    const persisted = await Device.findById(device._id);
    expect(persisted?.owner?.toString()).toBe(recipientId.toString());
    expect(persisted?.ownershipVerificationMethod).toBe("owner_transfer_confirmed");
    const transferRecord = await DeviceTransfer.findOne({ deviceId: String(device._id) });
    expect(transferRecord?.status).toBe("completed");
  });



  it("enforces delegated manager scope and revocation", async () => {
    const device = await Device.create({
      imei: "356938035643809",
      imeiHash: "d".repeat(64),
      owner: ownerId,
      status: "active",
      ownershipVerificationStatus: "verified",
    });

    const granted = await request(app)
      .post(`/api/devices/${device._id}/authorizations`)
      .set("Authorization", `Bearer ${ownerToken}`)
      .send({ userId: recipientId.toString(), relationship: "family", scopes: ["view"] });

    expect(granted.status).toBe(201);
    const authorizationId = granted.body.authorizedManagers[0].id;

    const allowed = await request(app)
      .get(`/api/devices/${device._id}`)
      .set("Authorization", `Bearer ${recipientToken}`);
    expect(allowed.status).toBe(200);

    const revoked = await request(app)
      .delete(`/api/devices/${device._id}/authorizations/${authorizationId}`)
      .set("Authorization", `Bearer ${ownerToken}`);
    expect(revoked.status).toBe(200);

    const denied = await request(app)
      .get(`/api/devices/${device._id}`)
      .set("Authorization", `Bearer ${recipientToken}`);
    expect(denied.status).toBe(404);
  });



  it("requires and rechecks active organization membership for organization delegation", async () => {
    const device = await Device.create({
      imei: "356938035643809",
      imeiHash: "e".repeat(64),
      owner: ownerId,
      status: "active",
      ownershipVerificationStatus: "verified",
    });
    const organizationId = new Types.ObjectId();
    await mongoose.connection.collection("organizationmembers").insertMany([
      { organization: organizationId, user: ownerId, role: "admin", status: "active" },
      { organization: organizationId, user: recipientId, role: "member", status: "active" },
    ]);

    const granted = await request(app)
      .post(`/api/devices/${device._id}/authorizations`)
      .set("Authorization", `Bearer ${ownerToken}`)
      .send({
        userId: recipientId.toString(),
        relationship: "organization",
        organizationId: organizationId.toString(),
        scopes: ["view"],
      });
    expect(granted.status).toBe(201);

    const allowed = await request(app)
      .get(`/api/devices/${device._id}`)
      .set("Authorization", `Bearer ${recipientToken}`);
    expect(allowed.status).toBe(200);

    await mongoose.connection.collection("organizationmembers").deleteOne({
      organization: organizationId,
      user: recipientId,
    });
    const denied = await request(app)
      .get(`/api/devices/${device._id}`)
      .set("Authorization", `Bearer ${recipientToken}`);
    expect(denied.status).toBe(404);
  });



  it("submits ownership claims without changing the current owner until manual adjudication", async () => {
    const device = await Device.create({
      imei: "356938035643809",
      imeiHash: "f".repeat(64),
      owner: recipientId,
      status: "active",
      ownershipVerificationStatus: "verified",
    });

    const evidence = await DeviceEvidence.create({
      deviceId: device._id, submittedBy: ownerId, evidenceType: "purchase_receipt",
      provider: "test-private", providerObjectKey: "private/test/claim-001",
      originalName: "receipt.pdf", mimeType: "application/pdf", sizeBytes: 2048,
      sha256: "a".repeat(64), status: "available", malwareScanStatus: "clean",
    });
    const submitted = await request(app)
      .post("/api/devices/claims")
      .set("Authorization", `Bearer ${ownerToken}`)
      .send({
        imei: "356938035643809",
        method: "purchase_receipt",
        evidenceReference: "storage:receipt:claim-001",
        evidenceIds: [String(evidence._id)],
      });
    expect(submitted.status).toBe(202);
    expect(submitted.body.status).toBe("pending_manual_review");

    const unchanged = await Device.findById(device._id);
    expect(unchanged?.owner?.toString()).toBe(recipientId.toString());

    const queue = await request(app)
      .get("/api/devices/claims/pending")
      .set("Authorization", `Bearer ${adminToken}`);
    expect(queue.status).toBe(200);
    expect(queue.body[0].identifierLast4).toBe("3809");
    expect(JSON.stringify(queue.body)).not.toContain("356938035643809");

    const reviewed = await request(app)
      .patch(`/api/devices/claims/${queue.body[0]._id}/review`)
      .set("Authorization", `Bearer ${adminToken}`)
      .send({
        decision: "approved",
        evidenceReviewed: true,
        reviewNote: "Purchase receipt checked against the claimant and device record.",
      });
    expect(reviewed.status).toBe(200);

    const changed = await Device.findById(device._id);
    expect(changed?.owner?.toString()).toBe(ownerId.toString());
    expect(changed?.ownershipVerificationMethod).toBe("purchase_receipt");
  });

  it("requires a persisted account even when a token signature is valid", async () => {
    const unknownId = new Types.ObjectId();
    const unknownToken = tokenFor(unknownId, "user");
    const response = await request(app)
      .get("/api/devices")
      .set("Authorization", `Bearer ${unknownToken}`);

    expect(response.status).toBe(401);
  });

  it("flags competing ownership claims and prevents approval while another claimant is active", async () => {
    const device = await Device.create({
      imei: "356938035643809", imeiHash: "7".repeat(64), owner: adminId,
      status: "active", ownershipVerificationStatus: "verified",
    });
    const first = await request(app).post("/api/devices/claims").set("Authorization", `Bearer ${ownerToken}`).send({
      imei: "356938035643809", method: "purchase_receipt", evidenceReference: "storage:claim:first-001",
    });
    const second = await request(app).post("/api/devices/claims").set("Authorization", `Bearer ${recipientToken}`).send({
      imei: "356938035643809", method: "purchase_receipt", evidenceReference: "storage:claim:second-001",
    });
    expect(first.status).toBe(202);
    expect(second.status).toBe(202);
    const claims = await DeviceOwnershipClaim.find({ deviceId: device._id }).sort({ createdAt: 1 });
    expect(claims).toHaveLength(2);
    expect(claims.every((claim) => claim.conflictFlag)).toBe(true);
    const review = await request(app).patch(`/api/devices/claims/${claims[0]._id}/review`)
      .set("Authorization", `Bearer ${adminToken}`)
      .send({ decision: "approved", evidenceReviewed: true, reviewNote: "Evidence reviewed; waiting for conflicting claimant adjudication." });
    expect(review.status).toBe(409);
  });

  it("places a device on security hold when an ownership dispute is opened", async () => {
    const device = await Device.create({
      imei: "356938035643809", imeiHash: "e".repeat(64), owner: ownerId,
      status: "active", ownershipVerificationStatus: "verified",
    });
    const opened = await request(app)
      .post(`/api/devices/${device._id}/disputes`)
      .set("Authorization", `Bearer ${recipientToken}`)
      .send({ reason: "ownership_conflict", description: "I have purchase evidence and dispute the current ownership record for this device." });
    expect(opened.status).toBe(202);
    expect(opened.body.securityHold).toBe(true);
    const persisted = await Device.findById(device._id);
    expect(persisted?.securityHold).toBe(true);
    expect(await DeviceDispute.countDocuments({ deviceId: device._id, active: true })).toBe(1);
  });

  it("blocks ownership transfer while a device dispute is active", async () => {
    const device = await Device.create({
      imei: "356938035643809", imeiHash: "f".repeat(64), owner: ownerId,
      status: "active", ownershipVerificationStatus: "verified", securityHold: true,
    });
    await DeviceDispute.create({
      deviceId: device._id, reporterId: recipientId, againstUserId: ownerId,
      reason: "ownership_conflict", description: "An active ownership conflict is under review.",
      status: "open", active: true, preDisputeStatus: "active",
    });
    const response = await request(app)
      .post(`/api/devices/${device._id}/transfers`)
      .set("Authorization", `Bearer ${ownerToken}`)
      .send({ toUserId: recipientId.toString(), transferType: "gift", termsAccepted: true });
    expect(response.status).toBe(423);
    expect(await DeviceTransfer.countDocuments({ deviceId: String(device._id) })).toBe(0);
  });

  it("requires an authorized reviewer to resolve a dispute and clears the hold only after adjudication", async () => {
    const device = await Device.create({
      imei: "356938035643809", imeiHash: "9".repeat(64), owner: ownerId,
      status: "suspended", ownershipVerificationStatus: "verified", securityHold: true,
    });
    const dispute = await DeviceDispute.create({
      deviceId: device._id, reporterId: recipientId, againstUserId: ownerId,
      reason: "unauthorized_access", description: "An unauthorized access dispute has been raised for review.",
      status: "open", active: true, preDisputeStatus: "suspended",
    });
    const denied = await request(app)
      .patch(`/api/devices/disputes/${dispute._id}/resolve`)
      .set("Authorization", `Bearer ${recipientToken}`)
      .send({ outcome: "owner_confirmed", evidenceReviewed: true, resolutionNote: "Evidence reviewed and current owner confirmed by reviewer." });
    expect(denied.status).toBe(403);
    const resolved = await request(app)
      .patch(`/api/devices/disputes/${dispute._id}/resolve`)
      .set("Authorization", `Bearer ${adminToken}`)
      .send({ outcome: "owner_confirmed", evidenceReviewed: true, resolutionNote: "Evidence reviewed and current owner confirmed by authorized reviewer." });
    expect(resolved.status).toBe(200);
    expect(resolved.body.securityHold).toBe(false);
    const persisted = await Device.findById(device._id);
    expect(persisted?.securityHold).toBe(false);
    expect(persisted?.status).toBe("suspended");
  });

  it("fails closed when private evidence storage is not configured", async () => {
    const device = await Device.create({
      imei: "356938035643809", imeiHash: "8".repeat(64), owner: ownerId,
      status: "pending_verification", ownershipVerificationStatus: "not_submitted",
    });
    const response = await request(app)
      .post(`/api/devices/${device._id}/evidence/upload-intent`)
      .set("Authorization", `Bearer ${ownerToken}`)
      .send({ evidenceType: "purchase_receipt", originalName: "receipt.pdf", mimeType: "application/pdf", sizeBytes: 1024, sha256: "a".repeat(64) });
    expect(response.status).toBe(503);
    expect(response.body.errorCode || response.body.code).toBeTruthy();
  });

});
