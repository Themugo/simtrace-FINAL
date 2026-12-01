import express from "express";
import request from "supertest";
import mongoose, { Types } from "mongoose";
import jwt from "jsonwebtoken";
import bcrypt from "bcryptjs";
import { MongoMemoryServer } from "mongodb-memory-server";
import { beforeAll, afterAll, beforeEach, describe, expect, it } from "vitest";
import recoveryRoutes from "../src/routes/recovery.routes.js";
import { Device } from "../src/models/device.model.js";
import { LostDeviceReport } from "../src/models/lostDeviceReport.model.js";
import { DeviceDispute } from "../src/models/deviceDispute.model.js";
import { DeviceEvidence } from "../src/models/deviceEvidence.model.js";
import { DeviceTransfer } from "../src/models/deviceTransfer.model.js";
import { AuditLog } from "../src/models/auditLog.model.js";
import { NotificationModel } from "../src/models/notification.model.js";
import { errorMiddleware } from "../src/middleware/error.middleware.js";
import { env } from "../src/config/environment.js";

describe("Phase 4 owner-authorized lost-device recovery lifecycle", () => {
  let mongo: MongoMemoryServer;
  let app: express.Express;
  let ownerId: Types.ObjectId;
  let otherId: Types.ObjectId;
  let adminId: Types.ObjectId;
  let ownerToken: string;
  let otherToken: string;
  let adminToken: string;
  let deviceId: Types.ObjectId;
  const password = "Owner-Pass-123!";
  const tokenFor = (id: Types.ObjectId, role = "user") => jwt.sign({ id: id.toString(), role, tokenVersion: 0 }, env.JWT_SECRET, { expiresIn: "10m" });

  beforeAll(async () => {
    mongo = await MongoMemoryServer.create();
    await mongoose.connect(mongo.getUri());
    await Promise.all([Device.init(), LostDeviceReport.init(), DeviceDispute.init(), DeviceEvidence.init(), DeviceTransfer.init()]);
    ownerId = new Types.ObjectId(); otherId = new Types.ObjectId(); adminId = new Types.ObjectId();
    const passwordHash = await bcrypt.hash(password, 10);
    await mongoose.connection.collection("users").insertMany([
      { _id: ownerId, name: "Owner", email: "owner@phase4.test", passwordHash, role: "user", tokenVersion: 0 },
      { _id: otherId, name: "Other", email: "other@phase4.test", passwordHash, role: "user", tokenVersion: 0 },
      { _id: adminId, name: "Reviewer", email: "reviewer@phase4.test", passwordHash, role: "admin", tokenVersion: 0 },
    ]);
    ownerToken = tokenFor(ownerId); otherToken = tokenFor(otherId); adminToken = tokenFor(adminId, "admin");
    app = express(); app.use(express.json()); app.use("/api/recovery", recoveryRoutes); app.use(errorMiddleware);
  });

  beforeEach(async () => {
    await Promise.all([LostDeviceReport.deleteMany({}), Device.deleteMany({}), DeviceDispute.deleteMany({}), DeviceEvidence.deleteMany({}), DeviceTransfer.deleteMany({}), AuditLog.deleteMany({}), NotificationModel.deleteMany({})]);
    const device = await Device.create({
      imei: `3569380356438${Math.floor(100 + Math.random() * 899)}`,
      owner: ownerId, status: "active", ownershipVerificationStatus: "verified",
      ownershipVerifiedAt: new Date(), make: "Samsung", model: "Galaxy",
      authorizedManagers: [{ userId: otherId, relationship: "family", scopes: ["view"], grantedBy: ownerId, grantedAt: new Date() }],
    });
    deviceId = device._id;
  });

  afterAll(async () => { await mongoose.disconnect(); await mongo.stop(); });

  it("completes report, internal security response, owner reauthentication, recovery and closure", async () => {
    const submitted = await request(app).post("/api/recovery/reports").set("Authorization", `Bearer ${ownerToken}`).send({
      deviceId: deviceId.toString(), classification: "suspected_theft", description: "The device went missing during my commute.",
      ownerConfirmation: true, evidenceIds: [],
    });
    expect(submitted.status).toBe(201);
    expect(submitted.body.report.status).toBe("ACTIVE");
    expect(submitted.body.securityResponse.remoteLock).toBe("unavailable_without_provider");
    const reportId = submitted.body.report.id;
    const update = await request(app).post(`/api/recovery/reports/${reportId}/updates`).set("Authorization", `Bearer ${ownerToken}`).send({ message: "I have checked with the transport office and added this timeline." });
    expect(update.status).toBe(200);
    expect(update.body.report.caseUpdates).toHaveLength(1);
    const lostDevice = await Device.findById(deviceId);
    expect(lostDevice?.status).toBe("lost");
    expect(lostDevice?.authorizedManagers[0].revokedAt).toBeTruthy();

    const recovery = await request(app).post(`/api/recovery/reports/${reportId}/recovery`).set("Authorization", `Bearer ${ownerToken}`).send({
      circumstances: "I found the device and it is now physically with me.", possessionStatus: "owner_possession", evidenceIds: [],
    });
    expect(recovery.status).toBe(200);
    expect(recovery.body.report.status).toBe("AWAITING_OWNER_CONFIRMATION");

    const wrongPassword = await request(app).post(`/api/recovery/reports/${reportId}/confirm-recovery`).set("Authorization", `Bearer ${ownerToken}`).send({ reason: "Device is back in my possession.", password: "wrong-password" });
    expect(wrongPassword.status).toBe(401);

    const confirmed = await request(app).post(`/api/recovery/reports/${reportId}/confirm-recovery`).set("Authorization", `Bearer ${ownerToken}`).send({ reason: "Device is physically back in my possession.", password });
    expect(confirmed.status).toBe(200);
    expect(confirmed.body.report.status).toBe("RECOVERED_CONFIRMED");
    expect((await Device.findById(deviceId))?.status).toBe("recovered");

    const closed = await request(app).post(`/api/recovery/reports/${reportId}/close`).set("Authorization", `Bearer ${ownerToken}`).send({ reason: "Recovery is complete and confirmed." });
    expect(closed.status).toBe(200);
    expect(closed.body.report.status).toBe("CLOSED");
    expect(await LostDeviceReport.countDocuments({ deviceId, active: true })).toBe(0);
    expect(await AuditLog.countDocuments({ resource: "lost_device_report" })).toBeGreaterThanOrEqual(4);
  });

  it("rejects reports from non-owners and unverified devices", async () => {
    const crossAccount = await request(app).post("/api/recovery/reports").set("Authorization", `Bearer ${otherToken}`).send({
      deviceId: deviceId.toString(), classification: "lost", description: "I am reporting another person's device.", ownerConfirmation: true,
    });
    expect(crossAccount.status).toBe(403);
    await Device.updateOne({ _id: deviceId }, { $set: { ownershipVerificationStatus: "pending_manual_review" } });
    const unverified = await request(app).post("/api/recovery/reports").set("Authorization", `Bearer ${ownerToken}`).send({
      deviceId: deviceId.toString(), classification: "lost", description: "This device is missing from my bag.", ownerConfirmation: true,
    });
    expect(unverified.status).toBe(403);
  });

  it("prevents duplicate active reports and routes third-party possession to dispute review", async () => {
    const first = await request(app).post("/api/recovery/reports").set("Authorization", `Bearer ${ownerToken}`).send({
      deviceId: deviceId.toString(), classification: "lost", description: "The phone is missing after travel.", ownerConfirmation: true,
    });
    expect(first.status).toBe(201);
    const duplicate = await request(app).post("/api/recovery/reports").set("Authorization", `Bearer ${ownerToken}`).send({
      deviceId: deviceId.toString(), classification: "lost", description: "Duplicate report for the same missing phone.", ownerConfirmation: true,
    });
    expect(duplicate.status).toBe(409);

    const escalation = await request(app).post(`/api/recovery/reports/${first.body.report.id}/recovery`).set("Authorization", `Bearer ${ownerToken}`).send({
      circumstances: "A third party says they have possession of the handset.", possessionStatus: "third_party_possession", evidenceIds: [],
    });
    expect(escalation.status).toBe(202);
    expect(escalation.body.report.status).toBe("ESCALATED");
    expect(await DeviceDispute.exists({ deviceId, active: true })).toBeTruthy();
    expect((await Device.findById(deviceId))?.securityHold).toBe(true);
  });

  it("does not expose precise location in the administrative case queue", async () => {
    const response = await request(app).post("/api/recovery/reports").set("Authorization", `Bearer ${ownerToken}`).send({
      deviceId: deviceId.toString(), classification: "lost", description: "The device went missing at the station.",
      lastKnownLocation: { label: "Central district" }, ownerConfirmation: true,
    });
    expect(response.status).toBe(201);
    const queue = await request(app).get("/api/recovery/admin/reports").set("Authorization", `Bearer ${adminToken}`);
    expect(queue.status).toBe(200);
    expect(JSON.stringify(queue.body)).not.toContain("Central district");
  });

  it("limits law-enforcement review queues to assigned cases and permits documented reviewer actions", async () => {
    const submitted = await request(app).post("/api/recovery/reports").set("Authorization", `Bearer ${ownerToken}`).send({
      deviceId: deviceId.toString(), classification: "lost", description: "The handset went missing from my bag.", ownerConfirmation: true,
    });
    expect(submitted.status).toBe(201);
    const reportId = submitted.body.report.id;
    const assigned = await request(app).post(`/api/recovery/admin/reports/${reportId}/assign`).set("Authorization", `Bearer ${adminToken}`).send({ reviewerId: adminId.toString() });
    expect(assigned.status).toBe(200);
    expect(assigned.body.report.status).toBe("UNDER_REVIEW");
    const requested = await request(app).post(`/api/recovery/admin/reports/${reportId}/request-information`).set("Authorization", `Bearer ${adminToken}`).send({ note: "Please confirm the last known date and time." });
    expect(requested.status).toBe(200);
    expect(requested.body.report.reviewerNotes).toContain("last known");
  });

});
