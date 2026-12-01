import { describe, it, expect, vi } from "vitest";
import request from "supertest";

// Live-operations routes are restricted to persisted super_admin sessions.
vi.mock("../db/index.js", async (importOriginal) => {
  const { userModelStub } = await import("./helpers/persistedSessionAuth.js");
  return { ...(await importOriginal<Record<string, unknown>>()), User: userModelStub };
});
vi.mock("../src/models/userSession.model.js", async () => {
  const { userSessionStub } = await import("./helpers/persistedSessionAuth.js");
  return { UserSession: userSessionStub };
});
import { createApp } from "../src/app.js";
import { signSessionToken } from "./helpers/persistedSessionAuth.js";
import { queueManager } from "../src/jobs/queues.js";
import { createDeviceLocationEvent } from "../src/events/device.events.js";
import { RedisService } from "../src/config/redis.js";

const app = createApp();
const superAdmin = `Bearer ${signSessionToken({ _id: "live-ops-super-admin", role: "super_admin" })}`;
const operator = `Bearer ${signSessionToken({ _id: "live-ops-operator", role: "user" })}`;

describe("Phase 3 Real-Time Infrastructure Tests", () => {
  it("Redis Service — should store and retrieve key-value data", async () => {
    await RedisService.set("test_key", "test_value", 60);
    const value = await RedisService.get("test_key");
    expect(value).toBe("test_value");
  });

  it("Queue System — should enqueue and process jobs across queues", async () => {
    const job = await queueManager.addJob("DEVICE_EVENTS_QUEUE", "ProcessDeviceLocation", {
      deviceId: "dev_991",
      lat: 1.2921,
      lng: 36.8219,
    });
    expect(job).toHaveProperty("id");
    expect(job).toHaveProperty("queue", "DEVICE_EVENTS_QUEUE");
  });

  it("Event System — should create standardized device location event envelope", () => {
    const event = createDeviceLocationEvent({
      deviceId: "dev_1001",
      lat: -1.286389,
      lng: 36.817223,
    });
    expect(event).toHaveProperty("eventId");
    expect(event.eventType).toBe("DEVICE_LOCATION_UPDATED");
    expect(event.severity).toBe("info");
    expect(event.payload).toHaveProperty("deviceId", "dev_1001");
  });

  it("GET /api/live/status — should return active connections and system health", async () => {
    const res = await request(app).get("/api/live/status").set("Authorization", superAdmin);
    expect(res.status).toBe(200);
    expect(res.body).toHaveProperty("success", true);
    expect(res.body.data).toHaveProperty("activeUsers");
    expect(res.body.data).toHaveProperty("queueMetrics");
  });

  it("GET /api/live/events — should return recent real-time event logs", async () => {
    const res = await request(app).get("/api/live/events").set("Authorization", superAdmin);
    expect(res.status).toBe(200);
    expect(res.body).toHaveProperty("success", true);
    expect(res.body.data).toHaveProperty("events");
  });

  it("GET /api/live/connections — should return active socket connections breakdown", async () => {
    const res = await request(app).get("/api/live/connections").set("Authorization", superAdmin);
    expect(res.status).toBe(200);
    expect(res.body).toHaveProperty("success", true);
    expect(res.body.data).toHaveProperty("totalConnections");
  });

  it("GET /api/live/* — rejects anonymous and non-super-admin callers", async () => {
    expect((await request(app).get("/api/live/status")).status).toBe(401);
    expect((await request(app).get("/api/live/status").set("Authorization", operator)).status).toBe(403);
  });
});
