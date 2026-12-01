import fs from "node:fs";
import mongoose from "mongoose";
import { connectDatabase } from "../src/config/database.js";
import { GovernmentAdoption, GovernanceUnit } from "../src/models/lawEnforcementGovernance.model.js";
import { appendGovernanceEvent, verifySignedAdoptionArtifact, type SignedAdoptionArtifact } from "../src/services/law-enforcement/adoption.service.js";

async function main() {
  const artifactPath = process.argv[2];
  const publicKeyPath = process.env.GOVERNMENT_ADOPTION_PUBLIC_KEY_PATH;
  if (!artifactPath || !publicKeyPath) throw new Error("Usage: npm run law-enforcement:bootstrap -- <signed-artifact.json> with GOVERNMENT_ADOPTION_PUBLIC_KEY_PATH set to an externally provisioned public key file");
  const artifact = JSON.parse(fs.readFileSync(artifactPath, "utf8")) as SignedAdoptionArtifact;
  const verified = verifySignedAdoptionArtifact(artifact, publicKeyPath);
  await connectDatabase();
  const session = await mongoose.startSession();
  try {
    await session.withTransaction(async () => {
      const existing = await GovernmentAdoption.findOne({ $or: [{ authorityId: verified.payload.authorityId }, { artifactNonce: verified.payload.nonce }] }).session(session);
      if (existing) throw new Error("Authority or adoption artifact nonce already exists; bootstrap replay rejected");
      const root = await GovernmentAdoption.findOne({ state: { $in: ["ADOPTION_VERIFIED", "APPROVED_FOR_TESTING", "TESTING_ONLY", "APPROVED_FOR_PRODUCTION", "ACTIVE", "SUSPENDED"] } }).session(session);
      if (root) throw new Error("A root government authority already exists; second bootstrap is prohibited");
      const p = verified.payload;
      await GovernmentAdoption.create([{
        authorityId: p.authorityId, authorityName: p.authorityName, countryCode: p.countryCode, jurisdictionCode: p.jurisdictionCode,
        responsibleBody: p.responsibleBody, legalMandateReference: p.legalMandateReference, instrumentReference: p.instrumentReference,
        instrumentSha256: p.instrumentSha256, issuer: p.issuer, signerKeyId: p.signerKeyId, signatureAlgorithm: p.signatureAlgorithm,
        artifactNonce: p.nonce, issuedAt: verified.issuedAt, expiresAt: verified.expiresAt, state: "ADOPTION_VERIFIED",
        approvals: verified.approvals.map(a => ({ approvalId: a.approvalId, actorId: a.actorId, role: a.role, decision: a.decision, approvedAt: new Date(a.approvedAt), evidenceDigest: a.evidenceDigest })),
        policyVersion: p.policyVersion,
      }], { session });
      await GovernanceUnit.create([{
        unitId: `root:${p.authorityId}`, officialCode: p.authorityId, officialName: p.authorityName,
        unitType: "NATIONAL_AUTHORITY", authorityId: p.authorityId, countryCode: p.countryCode,
        jurisdictionCode: p.jurisdictionCode, status: "ACTIVE", effectiveAt: verified.issuedAt,
        createdBy: p.issuer, approvedBy: p.issuer, version: 1,
      }], { session });
      await appendGovernanceEvent({ eventType: "GOVERNMENT_AUTHORITY_BOOTSTRAPPED_VERIFIED_PENDING_ACTIVATION", actorId: p.issuer, resourceType: "GOVERNMENT_AUTHORITY", resourceId: p.authorityId, payload: { payloadDigest: verified.payloadDigest, signerKeyId: p.signerKeyId, state: "ADOPTION_VERIFIED", operationalAccessEnabled: false }, session });
    });
    process.stdout.write("Government adoption artifact verified and authority record created in ADOPTION_VERIFIED state. Operational access remains disabled.\n");
  } finally { await session.endSession(); await mongoose.disconnect(); }
}

main().catch(error => { process.stderr.write(`${error instanceof Error ? error.message : "Bootstrap failed"}\n`); process.exitCode = 1; });
