import "dotenv/config";
import mongoose from "mongoose";
import { FamilyMembership, FamilyConsent, FamilyRelationshipSlot } from "../src/models/familySafety.model.js";
import { DeviceVerificationPolicy, DeviceVerificationUsage } from "../src/models/deviceVerificationUsage.model.js";

async function main() {
  const uri = process.env.MONGODB_URI || process.env.MONGO_URI;
  if (!uri) throw new Error("MONGODB_URI (or MONGO_URI) is required");
  await mongoose.connect(uri);
  await FamilyRelationshipSlot.syncIndexes();
  await DeviceVerificationUsage.syncIndexes();
  await DeviceVerificationPolicy.findByIdAndUpdate("personal-imei-check-policy", { $setOnInsert: { dailyLimit: 5 } }, { upsert: true, new: true, setDefaultsOnInsert: true });

  const memberships: any[] = await FamilyMembership.find({ role: { $in: ["guardian", "dependent"] }, status: "active" }).lean();
  const grouped = new Map<string, any[]>();
  for (const membership of memberships) {
    if (!membership.consentId) throw new Error(`Active relationship ${membership._id} has no consent; reconcile manually before migration`);
    const consent: any = await FamilyConsent.findById(membership.consentId).lean();
    if (!consent || consent.status !== "active" || (consent.expiresAt && consent.expiresAt <= new Date())) continue;
    const kind = membership.role === "guardian" ? "guardian_for_person" : "dependant_for_guardian";
    const userId = membership.role === "guardian" ? String(consent.userId) : String(consent.grantedToUserId);
    const key = `${kind}:${userId}`;
    grouped.set(key, [...(grouped.get(key) || []), { membership, consent, kind, userId }]);
  }

  for (const [key, rows] of grouped) {
    if (rows.length > 2) throw new Error(`Existing capacity violation ${key}: ${rows.length} active relationships. Resolve manually; migration will not discard relationships.`);
    for (let slot = 0; slot < rows.length; slot += 1) {
      const row = rows[slot];
      await FamilyRelationshipSlot.updateOne(
        { membershipId: row.membership._id },
        { $setOnInsert: { kind: row.kind, userId: row.userId, slot, membershipId: row.membership._id, consentId: row.consent._id } },
        { upsert: true },
      );
      await FamilyConsent.updateOne({ _id: row.consent._id }, { $set: { relationshipRole: row.membership.role } });
    }
  }

  console.log(JSON.stringify({ migratedActiveRelationships: memberships.length, capacityGroups: grouped.size, limits: { guardiansPerPerson: 2, dependantsPerGuardian: 2 }, imeiDailyLimitDefault: 5 }, null, 2));
  await mongoose.disconnect();
}

main().catch(async (error) => { console.error(error); await mongoose.disconnect().catch(() => undefined); process.exitCode = 1; });
