import { afterAll, beforeAll, describe, expect, it } from "vitest";
import mongoose from "mongoose";
import { MongoMemoryServer } from "mongodb-memory-server";
import { FamilyRelationshipSlot } from "../src/models/familySafety.model.js";
import { DeviceVerificationUsage } from "../src/models/deviceVerificationUsage.model.js";
import { consumePersonalImeiUsage } from "../src/routes/imei.routes.js";

let mongo: MongoMemoryServer;
describe("Personal account capacity and IMEI quota primitives", () => {
  beforeAll(async () => {
    mongo = await MongoMemoryServer.create();
    await mongoose.connect(mongo.getUri());
    await FamilyRelationshipSlot.syncIndexes();
    await DeviceVerificationUsage.syncIndexes();
  });
  afterAll(async () => { await mongoose.disconnect(); await mongo.stop(); });

  it("allows no more than two concurrent guardian reservations for a person", async () => {
    const membershipIds = [new mongoose.Types.ObjectId(), new mongoose.Types.ObjectId(), new mongoose.Types.ObjectId()];
    const consentIds = membershipIds.map(() => new mongoose.Types.ObjectId());
    const attempts = await Promise.all(membershipIds.map(async (membershipId, index) => {
      try {
        await FamilyRelationshipSlot.create({ kind: "guardian_for_person", userId: "person-1", slot: index === 2 ? 0 : index, membershipId, consentId: consentIds[index] });
        return true;
      } catch (error: any) { if (error?.code === 11000) return false; throw error; }
    }));
    expect(attempts.filter(Boolean)).toHaveLength(2);
    expect(await FamilyRelationshipSlot.countDocuments({ kind: "guardian_for_person", userId: "person-1" })).toBe(2);
  });

  it("enforces a personal IMEI daily quota atomically under concurrent requests", async () => {
    const attempts = await Promise.allSettled(Array.from({ length: 12 }, () => consumePersonalImeiUsage("personal-user-1", 4)));
    expect(attempts.filter((item) => item.status === "fulfilled")).toHaveLength(4);
    expect(attempts.filter((item) => item.status === "rejected")).toHaveLength(8);
    const usage = await DeviceVerificationUsage.findOne({ userId: "personal-user-1" }).lean() as any;
    expect(usage.used).toBe(4);
  });
});
