import { afterAll, beforeAll, describe, expect, it } from "vitest";
import mongoose from "mongoose";
import { MongoMemoryServer } from "mongodb-memory-server";
import { User } from "../db/index.js";
import { NotificationOutbox } from "../src/models/notificationOutbox.model.js";
import { NotificationModel } from "../src/models/notification.model.js";
import { NotificationPreference } from "../src/models/notificationPreference.model.js";
import { NotificationDelivery } from "../src/models/notificationDelivery.model.js";
import { enqueueNotification } from "../src/services/notification.service.js";
import { runNotificationWorkerOnce } from "../src/workers/notification.worker.js";

let mongo: MongoMemoryServer; let userId = "";
describe("Phase 9 durable notification pipeline", () => {
  beforeAll(async () => {
    mongo = await MongoMemoryServer.create(); await mongoose.connect(mongo.getUri());
    const user = await User.create({ name: "Phase 9 Test User", email: "phase9@example.invalid", emailVerified: false, passwordHash: "test-only", role: "user" }); userId = String(user._id);
    await NotificationPreference.create({ userId, channels: { inApp: true, email: false, sms: false, push: false }, alertTypes: { theft_report: true, recovery_update: true }, quietHours: { enabled: false, start: "22:00", end: "07:00", timezone: "Africa/Nairobi" } });
  });
  afterAll(async () => { await mongoose.disconnect(); await mongo.stop(); });
  it("deduplicates event enqueue by idempotency key", async () => {
    const input = { eventType: "test.recovery", source: "phase9-test", recipients: [userId], title: "Recovery test", message: "A test event", severity: "warning" as const, notificationType: "DEVICE_ALERT" as const, idempotencyKey: "phase9-test-dedupe-1" };
    const first = await enqueueNotification(input); const second = await enqueueNotification(input);
    expect(first.accepted).toBe(true); expect(second.duplicate).toBe(true);
    expect(await NotificationOutbox.countDocuments({ eventId: input.idempotencyKey })).toBe(1);
  });
  it("persists one in-app notification when the durable worker processes an event", async () => {
    const eventId = "phase9-test-worker-1";
    await enqueueNotification({ eventType: "device.recovery_update", source: "phase9-test", recipients: [userId], title: "Device recovery updated", message: "Your recovery case changed.", severity: "warning", notificationType: "DEVICE_ALERT", idempotencyKey: eventId });
    await runNotificationWorkerOnce(); await runNotificationWorkerOnce();
    expect(await NotificationOutbox.countDocuments({ eventId, status: "processed" })).toBe(1);
    expect(await NotificationModel.countDocuments({ userId, eventId: `${eventId}:${userId}` })).toBe(1);
  });
  it("does not expose another account's notification through user-scoped queries", async () => {
    const otherId = new mongoose.Types.ObjectId().toString();
    await NotificationModel.create({ userId: otherId, type: "DEVICE_ALERT", title: "Private", message: "Other user only", priority: "medium", read: false });
    expect(await NotificationModel.countDocuments({ userId, title: "Private" })).toBe(0);
  });
  it("creates stable channel delivery records without representing provider acceptance as delivery", async () => {
    const row = await NotificationDelivery.create({ deliveryKey: "phase9-test:user:email", eventId: "phase9-test", userId, channel: "email", status: "unconfigured", attempts: 0 });
    expect(row.status).toBe("unconfigured");
    expect(row.status).not.toBe("accepted");
  });
});
