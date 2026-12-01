import request from "supertest";
import mongoose from "mongoose";
import bcrypt from "bcryptjs";
import { MongoMemoryServer } from "mongodb-memory-server";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { createApp } from "../src/app.js";
import { User } from "../db/index.js";
import { UserSession } from "../src/models/userSession.model.js";
import { evaluatePersistedAccount } from "../src/security/authenticationFacts.js";
import jwt from "jsonwebtoken";
import { env } from "../src/config/environment.js";

describe("persisted authentication decision facts", () => {
  it("rejects missing accounts", () => {
    expect(evaluatePersistedAccount(null, 0)).toEqual({ allowed: false, reason: "account_missing" });
  });

  it.each([
    [{ disabled: true, role: "super_admin", tokenVersion: 0 }, 0],
    [{ isActive: false, role: "super_admin", tokenVersion: 0 }, 0],
    [{ status: "suspended", role: "super_admin", tokenVersion: 0 }, 0],
    [{ status: "deleted", role: "super_admin", tokenVersion: 0 }, 0],
    [{ status: "blocked", role: "super_admin", tokenVersion: 0 }, 0],
  ])("rejects disabled account states", (account, tokenVersion) => {
    expect(evaluatePersistedAccount(account, tokenVersion)).toEqual({ allowed: false, reason: "account_disabled" });
  });

  it("rejects a stale token version", () => {
    expect(evaluatePersistedAccount({ role: "user", tokenVersion: 2 }, 1)).toEqual({ allowed: false, reason: "token_revoked" });
  });

  it("returns the current persisted role rather than a JWT role", () => {
    expect(evaluatePersistedAccount({ role: "user", tokenVersion: 0 }, 0)).toEqual({ allowed: true, role: "user", tokenVersion: 0 });
  });

  it("defaults absent role and token version to least privilege", () => {
    expect(evaluatePersistedAccount({}, undefined)).toEqual({ allowed: true, role: "user", tokenVersion: 0 });
  });
});

describe("active modular authentication boundary", () => {
  const app = createApp();
  let mongo: MongoMemoryServer;
  let email = "phase1-user@simtrace.test";
  const password = "CorrectHorseBattery2026!";

  beforeAll(async () => {
    mongo = await MongoMemoryServer.create();
    await mongoose.connect(mongo.getUri());
    await User.create({
      name: "Phase One Test User", email, passwordHash: await bcrypt.hash(password, 10),
      role: "user", tokenVersion: 0, emailVerified: true, loginAttempts: 0,
    });
  });

  afterAll(async () => {
    await mongoose.disconnect();
    await mongo.stop();
  });

  it("authenticates a persisted user and exposes the persisted /me profile", async () => {
    const login = await request(app).post("/api/auth/login").send({ email, password });
    expect(login.status).toBe(200);
    expect(login.body.token).toBeTruthy();
    expect(login.body.user.email).toBe(email);
    expect(await UserSession.countDocuments({ userId: String(login.body.user.id) })).toBe(1);

    const me = await request(app).get("/api/auth/me").set("Authorization", `Bearer ${login.body.token}`);
    expect(me.status).toBe(200);
    expect(me.body.email).toBe(email);
    expect(me.body.passwordHash).toBeUndefined();
  });

  it("rotates refresh sessions and rejects reuse of the previous access token", async () => {
    const login = await request(app).post("/api/auth/login").send({ email, password });
    const oldToken = login.body.token;
    const refresh = await request(app).post("/api/auth/refresh").set("Authorization", `Bearer ${oldToken}`);
    expect(refresh.status).toBe(200);
    expect(refresh.body.token).toBeTruthy();
    expect(refresh.body.token).not.toBe(oldToken);

    const oldMe = await request(app).get("/api/auth/me").set("Authorization", `Bearer ${oldToken}`);
    expect(oldMe.status).toBe(401);
    const newMe = await request(app).get("/api/auth/me").set("Authorization", `Bearer ${refresh.body.token}`);
    expect(newMe.status).toBe(200);
  });

  it("revokes the current session on logout", async () => {
    const login = await request(app).post("/api/auth/login").send({ email, password });
    const token = login.body.token;
    const logout = await request(app).post("/api/auth/logout").set("Authorization", `Bearer ${token}`);
    expect(logout.status).toBe(200);
    const me = await request(app).get("/api/auth/me").set("Authorization", `Bearer ${token}`);
    expect(me.status).toBe(401);
  });


  it("uses the current persisted role instead of a stale privileged JWT claim", async () => {
    const adminEmail = "demoted-admin@simtrace.test";
    const admin = await User.create({
      name: "Demoted Admin", email: adminEmail, passwordHash: await bcrypt.hash(password, 10),
      role: "super_admin", tokenVersion: 0, emailVerified: true,
    });
    const login = await request(app).post("/api/auth/login").send({ email: adminEmail, password });
    expect(login.status).toBe(200);

    await User.updateOne({ _id: admin._id }, { $set: { role: "user" } });
    const privileged = await request(app).get("/api/live/status")
      .set("Authorization", `Bearer ${login.body.token}`);
    expect(privileged.status).toBe(403);
  });

  it("blocks a suspended persisted account from authenticated AI routes", async () => {
    const suspendedEmail = "suspended-user@simtrace.test";
    const account = await User.create({
      name: "Suspended User", email: suspendedEmail, passwordHash: await bcrypt.hash(password, 10),
      role: "user", tokenVersion: 0, emailVerified: true,
    });
    const login = await request(app).post("/api/auth/login").send({ email: suspendedEmail, password });
    expect(login.status).toBe(200);

    await User.collection.updateOne({ _id: account._id }, { $set: { status: "suspended" } });
    const response = await request(app).get("/api/ai-intelligence/capabilities")
      .set("Authorization", `Bearer ${login.body.token}`);
    expect(response.status).toBe(403);
  });

  it("rejects access tokens after the persisted token version changes", async () => {
    const versionEmail = "revoked-version@simtrace.test";
    const account = await User.create({
      name: "Revoked Version User", email: versionEmail, passwordHash: await bcrypt.hash(password, 10),
      role: "user", tokenVersion: 0, emailVerified: true,
    });
    const login = await request(app).post("/api/auth/login").send({ email: versionEmail, password });
    expect(login.status).toBe(200);

    await User.updateOne({ _id: account._id }, { $inc: { tokenVersion: 1 } });
    const response = await request(app).get("/api/ai-intelligence/capabilities")
      .set("Authorization", `Bearer ${login.body.token}`);
    expect(response.status).toBe(401);
  });

  it("does not accept a legacy plaintext user API key for personal account access", async () => {
    const apiKeyEmail = "legacy-api-key@simtrace.test";
    await User.create({
      name: "Legacy API Key User", email: apiKeyEmail, passwordHash: await bcrypt.hash(password, 10),
      role: "user", tokenVersion: 0, emailVerified: true, apiKey: "legacy-plaintext-user-key",
    });
    const response = await request(app).get("/api/auth/me")
      .set("x-api-key", "legacy-plaintext-user-key");
    expect(response.status).toBe(401);
  });

  it("rejects signed JWTs that do not reference a persisted session", async () => {
    const noSessionEmail = "sessionless-token@simtrace.test";
    const account = await User.create({
      name: "Sessionless Token User", email: noSessionEmail, passwordHash: await bcrypt.hash(password, 10),
      role: "super_admin", tokenVersion: 0, emailVerified: true,
    });
    const token = jwt.sign({ userId: String(account._id), role: "super_admin", email: noSessionEmail }, env.JWT_SECRET, { expiresIn: "5m" });
    const response = await request(app).get("/api/live/status").set("Authorization", `Bearer ${token}`);
    expect(response.status).toBe(401);
  });

  it("does not mint a token for an unknown account", async () => {
    const response = await request(app)
      .post("/api/auth/login")
      .send({ email: "missing@simtrace.test", password });
    expect(response.status).toBe(401);
    expect(response.body.token).toBeUndefined();
  });
});
