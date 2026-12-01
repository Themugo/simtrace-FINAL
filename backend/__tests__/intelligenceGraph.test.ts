import { describe, it, expect, vi, beforeAll, afterAll } from "vitest";
import request from "supertest";
import mongoose from "mongoose";
import { MongoMemoryServer } from "mongodb-memory-server";

// The intelligence graph is restricted to persisted super_admin sessions.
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

const app = createApp();
const superAdmin = `Bearer ${signSessionToken({ _id: "graph-super-admin", role: "super_admin" })}`;
const analyst = `Bearer ${signSessionToken({ _id: "graph-ordinary-user", role: "user" })}`;

describe("Phase 4 Intelligence Graph Engine Tests", () => {
  let createdEntityId: string;
  let targetEntityId: string;
  let mongo: MongoMemoryServer;

  beforeAll(async () => {
    mongo = await MongoMemoryServer.create();
    await mongoose.connect(mongo.getUri());
  });
  afterAll(async () => { await mongoose.disconnect(); await mongo?.stop(); });

  it("rejects anonymous and non-super-admin callers", async () => {
    expect((await request(app).get("/api/intelligence/search?query=IMEI")).status).toBe(401);
    expect((await request(app).get("/api/intelligence/search?query=IMEI").set("Authorization", analyst)).status).toBe(403);
  });

  it("POST /api/intelligence/entity — should create a graph entity (Device)", async () => {
    const res = await request(app)
      .post("/api/intelligence/entity")
      .set("Authorization", superAdmin)
      .send({
        entityType: "DEVICE",
        externalId: "IMEI358992019921101",
        name: "Samsung Galaxy S24 Ultra",
        metadata: { brand: "Samsung", model: "S24 Ultra" },
      });

    expect(res.status).toBe(201);
    expect(res.body.success).toBe(true);
    expect(res.body.data.entity).toHaveProperty("_id");
    expect(res.body.data.entity).toHaveProperty("externalId", "IMEI358992019921101");
    createdEntityId = res.body.data.entity._id;
  });

  it("POST /api/intelligence/entity — should create a second target graph entity (SIM Card)", async () => {
    const res = await request(app)
      .post("/api/intelligence/entity")
      .set("Authorization", superAdmin)
      .send({
        entityType: "SIM_CARD",
        externalId: "IMSI89254010099120",
        name: "Safaricom SIM +254700000111",
        metadata: { carrier: "Safaricom" },
      });

    expect(res.status).toBe(201);
    expect(res.body.data.entity).toHaveProperty("_id");
    targetEntityId = res.body.data.entity._id;
  });

  it("POST /api/intelligence/relationship — should link Device and SIM Card", async () => {
    const res = await request(app)
      .post("/api/intelligence/relationship")
      .set("Authorization", superAdmin)
      .send({
        sourceEntityId: createdEntityId,
        targetEntityId: targetEntityId,
        relationshipType: "DEVICE_USED_SIM",
        confidenceScore: 0.98,
      });

    expect(res.status).toBe(201);
    expect(res.body.success).toBe(true);
    expect(res.body.data.relationship).toHaveProperty("relationshipType", "DEVICE_USED_SIM");
  });

  it("GET /api/intelligence/search — should find entities matching search query", async () => {
    const res = await request(app).get("/api/intelligence/search?query=IMEI35899201").set("Authorization", superAdmin);
    expect(res.status).toBe(200);
    expect(res.body.success).toBe(true);
    expect(res.body.data.results.length).toBeGreaterThan(0);
  });

  it("GET /api/intelligence/graph/:entityId — should build nodes and edges payload for visualization", async () => {
    const res = await request(app).get(`/api/intelligence/graph/${createdEntityId}`).set("Authorization", superAdmin);
    expect(res.status).toBe(200);
    expect(res.body.success).toBe(true);
    expect(res.body.data).toHaveProperty("nodes");
    expect(res.body.data).toHaveProperty("edges");
    expect(res.body.data.nodes.length).toBeGreaterThanOrEqual(2);
    expect(res.body.data.edges.length).toBeGreaterThanOrEqual(1);
  });

  it("GET /api/intelligence/risk/:entityId — unscoped legacy risk evaluation is retired", async () => {
    const res = await request(app).get(`/api/intelligence/risk/${createdEntityId}`).set("Authorization", superAdmin);
    expect(res.status).toBe(410);
    expect(res.body.errorCode).toBe("LEGACY_RISK_ENDPOINT_RETIRED");
  });

  it("GET /api/intelligence/entity/:id/timeline — should return event timeline", async () => {
    const res = await request(app).get(`/api/intelligence/entity/${createdEntityId}/timeline`).set("Authorization", superAdmin);
    expect(res.status).toBe(200);
    expect(res.body.success).toBe(true);
    expect(res.body.data).toHaveProperty("events");
  });
});
