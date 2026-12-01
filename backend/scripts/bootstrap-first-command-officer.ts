import crypto from "node:crypto";
import fs from "node:fs";
import mongoose from "mongoose";
import { connectDatabase } from "../src/config/database.js";
import { User } from "../db/index.js";
import { GovernmentAdoption, GovernanceUnit } from "../src/models/lawEnforcementGovernance.model.js";
import {
  GovernmentOfficerIdentity, GovernmentOfficerAppointment, GovernmentOfficerAssignment,
  OfficerRoleGrant, OfficerBootstrapNonce,
} from "../src/models/lawEnforcementOfficer.model.js";
import { appendGovernanceEvent } from "../src/services/law-enforcement/adoption.service.js";

interface BootstrapArtifact {
  payload: {
    schemaVersion: "1"; nonce: string; authorityId: string; userId: string; officerId: string;
    agencyId: string; countryCode: string; jurisdictionCode: string; personnelIdentifier: string;
    legalName: string; unitId: string; stationId?: string; appointmentId: string; appointmentType: string;
    rankCode: string; assignmentId: string; assignmentType: string; roleGrantId: string;
    roleCode: "NATIONAL_COMMAND_ADMIN"; issuedAt: string; expiresAt: string; issuer: string;
  };
  signature: string;
}
const canonical = (v: unknown) => JSON.stringify(v);
const digest = (v: string) => crypto.createHash("sha256").update(v).digest("hex");

async function main() {
  const artifactPath = process.argv[2];
  const publicKeyPath = process.env.OFFICER_COMMAND_BOOTSTRAP_PUBLIC_KEY_PATH;
  const expectedKeyId = process.env.OFFICER_COMMAND_BOOTSTRAP_KEY_ID;
  const keyIdFromArtifact = process.env.OFFICER_COMMAND_BOOTSTRAP_ARTIFACT_KEY_ID;
  const hmacKey = process.env.OFFICER_IDENTIFIER_HMAC_KEY;
  if (!artifactPath || !publicKeyPath || !expectedKeyId || keyIdFromArtifact !== expectedKeyId || !hmacKey || hmacKey.length < 32) {
    throw new Error("Usage: npm run law-enforcement:bootstrap-officer -- <signed-artifact.json>; provision OFFICER_COMMAND_BOOTSTRAP_PUBLIC_KEY_PATH, OFFICER_COMMAND_BOOTSTRAP_KEY_ID, OFFICER_COMMAND_BOOTSTRAP_ARTIFACT_KEY_ID and OFFICER_IDENTIFIER_HMAC_KEY out of band");
  }
  const artifact = JSON.parse(fs.readFileSync(artifactPath, "utf8")) as BootstrapArtifact;
  const p = artifact.payload;
  if (!p || p.schemaVersion !== "1" || !/^[A-Za-z0-9_-]{22,128}$/.test(p.nonce) || !artifact.signature) throw new Error("Malformed officer bootstrap artifact");
  const issuedAt = new Date(p.issuedAt), expiresAt = new Date(p.expiresAt), now = new Date();
  if (!Number.isFinite(issuedAt.getTime()) || !Number.isFinite(expiresAt.getTime()) || issuedAt > now || expiresAt <= now || expiresAt.getTime() - issuedAt.getTime() > 86400000) throw new Error("Officer bootstrap artifact is expired, future-dated or exceeds 24-hour validity");
  const key = crypto.createPublicKey(fs.readFileSync(publicKeyPath, "utf8"));
  if (!crypto.verify(null, Buffer.from(canonical(p)), key, Buffer.from(artifact.signature, "base64"))) throw new Error("Officer bootstrap signature verification failed");
  if (p.roleCode !== "NATIONAL_COMMAND_ADMIN" || !p.userId || !p.officerId || !p.authorityId || !p.unitId || !p.appointmentId || !p.assignmentId || !p.roleGrantId) throw new Error("Bootstrap payload is incomplete or requests an unsupported root role");
  await connectDatabase();
  const session = await mongoose.startSession();
  try {
    await session.withTransaction(async () => {
      const authority = await GovernmentAdoption.findOne({ authorityId: p.authorityId, state: "ACTIVE", expiresAt: { $gt: now } }).session(session).lean();
      if (!authority) throw new Error("Government authority must already be ACTIVE and unexpired");
      const unit = await GovernanceUnit.findOne({ unitId: p.unitId, authorityId: p.authorityId, status: "ACTIVE" }).session(session).lean();
      if (!unit || (p.stationId && p.stationId !== p.unitId && !await GovernanceUnit.findOne({ unitId: p.stationId, authorityId: p.authorityId, unitType: "STATION", status: "ACTIVE", parentUnitId: p.unitId }).session(session).lean())) throw new Error("Bootstrap unit/station is not an active authorized hierarchy unit");
      if (!await User.findById(p.userId).session(session).lean()) throw new Error("Linked SIMTRACE user account does not exist");
      if (await OfficerBootstrapNonce.findOne({ nonce: p.nonce }).session(session).lean()) throw new Error("Officer bootstrap nonce replay rejected");
      if (await GovernmentOfficerIdentity.findOne({ $or: [{ officerId: p.officerId }, { linkedUserId: p.userId }] }).session(session).lean()) throw new Error("Officer identity or account is already linked");
      const personnelIdDigest = crypto.createHmac("sha256", hmacKey).update(p.personnelIdentifier.normalize("NFKC").trim().toUpperCase()).digest("hex");
      const personnelIdLast4 = p.personnelIdentifier.slice(-4);
      await OfficerBootstrapNonce.create([{ nonce: p.nonce, artifactDigest: digest(canonical(p)), officerId: p.officerId }], { session });
      await GovernmentOfficerIdentity.create([{
        officerId: p.officerId, authorityId: p.authorityId, agencyId: p.agencyId, countryCode: p.countryCode,
        jurisdictionCode: p.jurisdictionCode, personnelIdDigest, personnelIdLast4, legalName: p.legalName,
        linkedUserId: p.userId, status: "VERIFIED", verificationMethod: "OFFICIAL_DOCUMENT",
        verificationReference: `signed-bootstrap:${p.nonce}`, verifiedBy: p.issuer, verifiedAt: now, evidence: [], version: 1,
      }], { session });
      await GovernmentOfficerAppointment.create([{
        appointmentId: p.appointmentId, officerId: p.officerId, authorityId: p.authorityId, agencyId: p.agencyId,
        appointmentType: p.appointmentType, rankCode: p.rankCode, status: "ACTIVE", effectiveFrom: now,
        submittedBy: p.issuer, approvedBy: p.issuer, approvedAt: now, evidence: [], version: 1,
      }], { session });
      await GovernmentOfficerAssignment.create([{
        assignmentId: p.assignmentId, officerId: p.officerId, authorityId: p.authorityId, agencyId: p.agencyId,
        unitId: p.unitId, stationId: p.stationId, assignmentType: p.assignmentType, appointmentId: p.appointmentId,
        status: "ACTIVE", effectiveFrom: now, submittedBy: p.issuer, approvedBy: p.issuer, approvedAt: now, version: 1,
      }], { session });
      await OfficerRoleGrant.create([{
        grantId: p.roleGrantId, officerId: p.officerId, authorityId: p.authorityId,
        roleCode: "NATIONAL_COMMAND_ADMIN", scopeUnitIds: [p.unitId], effectiveFrom: now,
        status: "ACTIVE", grantedBy: p.issuer, approvedBy: p.issuer, version: 1,
      }], { session });
      await appendGovernanceEvent({
        eventType: "FIRST_COMMAND_OFFICER_BOOTSTRAPPED_FROM_SIGNED_GOVERNMENT_ARTIFACT",
        actorId: p.issuer, resourceType: "OFFICER_IDENTITY", resourceId: p.officerId,
        payload: { artifactDigest: digest(canonical(p)), nonce: p.nonce, authorityId: p.authorityId, unitId: p.unitId, roleCode: p.roleCode },
        session,
      });
    });
    process.stdout.write("Signed first-command-officer bootstrap completed. This does not enable device, case, personal-data, evidence-disclosure or location operations.\n");
  } finally { await session.endSession(); await mongoose.disconnect(); }
}
main().catch(error => { process.stderr.write(`${error instanceof Error ? error.message : "Officer bootstrap failed"}\n`); process.exitCode = 1; });
