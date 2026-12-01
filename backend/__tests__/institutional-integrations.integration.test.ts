import { afterAll, beforeAll, describe, expect, it } from "vitest";
import mongoose from "mongoose";
import jwt from "jsonwebtoken";
import { randomUUID } from "node:crypto";
import request from "supertest";
import { MongoMemoryServer } from "mongodb-memory-server";
import { User } from "../db/index.js";
import { createApp } from "../src/app.js";
import { InstitutionalPartner, InstitutionalMember, InstitutionalAgreement, InstitutionalScopeGrant, InstitutionalAuthorization, InstitutionalAccessRequest, InstitutionalAuditEvent, InstitutionalEvidence } from "../src/models/institutional.model.js";
import { runInstitutionalExpirySweep } from "../src/workers/notification.worker.js";

let mongo: MongoMemoryServer; const app = createApp(); const secret = process.env.JWT_SECRET || "test-secret-key";
let ownerId = "", targetId = "", adminId = "", admin2Id = "", staffId = "";
const token = (userId: string, role = "user") => jwt.sign({ userId, role, tokenVersion: 0 }, secret, { expiresIn: "1h" });
const auth = (id: string, role = "user") => ({ Authorization: `Bearer ${token(id, role)}` });
async function cleanInstitutionalEvidence(partnerId: any, submittedBy: string, evidenceType: any) {
  const item = await InstitutionalEvidence.create({ partnerId, submittedBy, evidenceType, provider: "test-private-store", providerObjectKey: `quarantine/test/${randomUUID()}`, originalName: `${evidenceType}.pdf`, mimeType: "application/pdf", sizeBytes: 12, sha256: "a".repeat(64), status: "available", malwareScanStatus: "clean", malwareScan: { provider: "test-scanner", status: "clean", scannedAt: new Date() } });
  return `private://institutional-evidence/${String(item._id)}`;
}

describe("Institutional integration governance", () => {
 beforeAll(async () => {
  mongo = await MongoMemoryServer.create(); await mongoose.connect(mongo.getUri());
  const owner = await User.create({ name: "Institution Owner", email: "institution-owner@example.invalid", passwordHash: "test" });
  const target = await User.create({ name: "Data Subject", email: "subject@example.invalid", passwordHash: "test" });
  const admin = await User.create({ name: "Governance Admin", email: "governance@example.invalid", passwordHash: "test", role: "admin" });
  const staff = await User.create({ name: "Institution Staff", email: "institution-staff@example.invalid", passwordHash: "test" });
  const admin2 = await User.create({ name: "Independent Emergency Reviewer", email: "governance-two@example.invalid", passwordHash: "test", role: "admin" });
  ownerId = String(owner._id); targetId = String(target._id); adminId = String(admin._id); admin2Id = String(admin2._id); staffId = String(staff._id);
 });
 afterAll(async () => { await mongoose.disconnect(); await mongo.stop(); });

 it("does not allow an unimplemented device or telecom capability to be granted", async () => {
  const partner = await InstitutionalPartner.create({ legalName: "Unimplemented Scope Institution", category: "telecom", country: "KE", jurisdiction: "KE", createdBy: ownerId, ownerUserIds: [ownerId], memberUserIds: [ownerId], verificationStatus: "verified", verificationExpiresAt: new Date(Date.now() + 86400000 * 365), status: "pending", verificationEvidence: [] });
  const evidenceRef = await cleanInstitutionalEvidence(partner._id, ownerId, "institution_registration"); partner.verificationEvidence = [{ reference: evidenceRef, documentType: "registration", submittedAt: new Date() }]; await partner.save();
  const agreementRef = await cleanInstitutionalEvidence(partner._id, ownerId, "agreement"); const signatureA = await cleanInstitutionalEvidence(partner._id, ownerId, "signature"); const signatureB = await cleanInstitutionalEvidence(partner._id, admin2Id, "signature");
  const agreement = await InstitutionalAgreement.create({ partnerId: partner._id, title: "Telecom integration agreement", category: "telecom_integration", documentReference: agreementRef, permittedPurposes: ["Device identifier verification"], status: "active", effectiveAt: new Date(Date.now()-1000), expiresAt: new Date(Date.now()+86400000*30), createdBy: ownerId, institutionalSignatory: { name: "A", title: "B", evidenceReference: signatureA, signedAt: new Date() }, simtraceSignatory: { name: "C", title: "D", evidenceReference: signatureB, signedAt: new Date() } });
  await request(app).post(`/api/institutional/admin/agreements/${agreement._id}/scopes`).set(auth(adminId, "admin")).send({ scope: "device.identifier.verify", purpose: "Device identifier verification", allowedFields: ["identifier_valid"] }).expect(409);
  expect(await InstitutionalScopeGrant.countDocuments({ agreementId: agreement._id })).toBe(0);
 });

 it("requires verification, executed agreement, approved scope and subject authorization before minimal disclosure", async () => {
  const created = await request(app).post("/api/institutional/partners").set(auth(ownerId)).send({ legalName: "Example Telecom Ltd", category: "telecom", country: "KE", jurisdiction: "KE" }).expect(201);
  const partnerId = String(created.body.partner._id);
  expect(created.body.partner.status).toBe("pending");
  expect(await InstitutionalMember.countDocuments({ partnerId, userId: ownerId, role: "owner" })).toBe(1);
  const staffInvite = await request(app).post(`/api/institutional/partners/${partnerId}/staff`).set(auth(ownerId)).send({ userId: staffId, role: "request_officer", permissions: ["request.submit", "request.read"] }).expect(201);
  expect(staffInvite.body.staff.status).toBe("invited");
  const staffPending = await request(app).get("/api/institutional/staff/invitations/mine").set(auth(staffId)).expect(200);
  expect(staffPending.body.invitations).toHaveLength(1);
  await request(app).post(`/api/institutional/staff/${staffInvite.body.staff._id}/accept`).set(auth(staffId)).send({}).expect(200);
  expect(await InstitutionalMember.countDocuments({ partnerId, userId: staffId, status: "active" })).toBe(1);
  const verificationEvidenceRef = await cleanInstitutionalEvidence(partnerId, ownerId, "institution_registration");
  await request(app).post(`/api/institutional/partners/${partnerId}/verification-evidence`).set(auth(ownerId)).send({ reference: verificationEvidenceRef, documentType: "company_registration" }).expect(201);
  await request(app).post(`/api/institutional/admin/partners/${partnerId}/review`).set(auth(adminId, "admin")).send({ decision: "verified", reason: "Registration evidence independently checked" }).expect(200);
  const agreementDocumentRef = await cleanInstitutionalEvidence(partnerId, ownerId, "agreement");
  const agreement = await request(app).post(`/api/institutional/partners/${partnerId}/agreements`).set(auth(ownerId)).send({ title: "Limited account verification agreement", category: "data_sharing", documentReference: agreementDocumentRef, permittedPurposes: ["Account existence verification"] }).expect(201);
  const agreementId = String(agreement.body.agreement._id);
  for (const status of ["internal_review", "partner_review", "approved_for_signature"]) await request(app).post(`/api/institutional/admin/agreements/${agreementId}/transition`).set(auth(adminId, "admin")).send({ status, reason: "Review stage complete" }).expect(200);
  const partnerSignatureRef = await cleanInstitutionalEvidence(partnerId, ownerId, "signature");
  const simtraceSignatureRef = await cleanInstitutionalEvidence(partnerId, adminId, "signature");
  await request(app).post(`/api/institutional/admin/agreements/${agreementId}/transition`).set(auth(adminId, "admin")).send({ status: "executed", institutionalSignatory: { name: "Partner Signatory", title: "Director", evidenceReference: partnerSignatureRef }, simtraceSignatory: { name: "SIMTRACE Signatory", title: "Director", evidenceReference: simtraceSignatureRef } }).expect(403);
  await request(app).post(`/api/institutional/admin/agreements/${agreementId}/transition`).set(auth(admin2Id, "admin")).send({ status: "executed", institutionalSignatory: { name: "Partner Signatory", title: "Director", evidenceReference: partnerSignatureRef }, simtraceSignatory: { name: "SIMTRACE Signatory", title: "Director", evidenceReference: simtraceSignatureRef } }).expect(200);
  await request(app).post(`/api/institutional/admin/agreements/${agreementId}/transition`).set(auth(admin2Id, "admin")).send({ status: "active", effectiveAt: new Date().toISOString(), expiresAt: new Date(Date.now() + 86400000 * 30).toISOString() }).expect(200);
  const grant = await request(app).post(`/api/institutional/admin/agreements/${agreementId}/scopes`).set(auth(adminId, "admin")).send({ scope: "account.verify", purpose: "Account existence verification", allowedFields: ["account_exists"], maxRequestsPerDay: 10 }).expect(201);
  expect(grant.body.grant.status).toBe("active");
  const consent = await request(app).post(`/api/institutional/partners/${partnerId}/authorizations`).set(auth(targetId)).send({ subjectUserId: targetId, scopes: ["account.verify"], purpose: "Account existence verification", basis: "subject_consent" }).expect(201);
  const access = await request(app).post(`/api/institutional/partners/${partnerId}/requests`).set(auth(ownerId)).send({ targetUserId: targetId, scope: "account.verify", purpose: "Account existence verification", authorizationId: String(consent.body.authorization._id) }).expect(201);
  await request(app).post(`/api/institutional/admin/requests/${access.body.request._id}/review`).set(auth(adminId, "admin")).send({ decision: "approved", reason: "Consent and agreement verified" }).expect(200);
  const executed = await request(app).post(`/api/institutional/admin/requests/${access.body.request._id}/execute`).set(auth(adminId, "admin")).send({}).expect(200);
  expect(executed.body.result).toEqual(expect.objectContaining({ accountExists: true, disclosedFields: ["account_exists"] }));
  expect(await InstitutionalAccessRequest.countDocuments({ status: "completed" })).toBe(1);
  expect(await InstitutionalAuditEvent.countDocuments({ action: "disclosure.executed", outcome: "allowed" })).toBe(1);
 });

 it("rejects maker-checker self-approval and blocks execution after subject authorization revocation", async () => {
  const partner = await InstitutionalPartner.create({ legalName: "Revocation Test Institution", category: "corporate", country: "KE", jurisdiction: "KE", createdBy: ownerId, ownerUserIds: [ownerId], memberUserIds: [ownerId], verificationStatus: "verified", verificationExpiresAt: new Date(Date.now() + 86400000 * 365), status: "active" });
  const agreement = await InstitutionalAgreement.create({ partnerId: partner._id, title: "Revocation Agreement", category: "data_sharing", documentReference: "private://agreement/revoke", status: "active", effectiveAt: new Date(Date.now()-1000), expiresAt: new Date(Date.now()+86400000*30), createdBy: ownerId, institutionalSignatory: { name: "A", title: "B", signedAt: new Date() }, simtraceSignatory: { name: "C", title: "D", signedAt: new Date() } });
  await InstitutionalScopeGrant.create({ partnerId: partner._id, agreementId: agreement._id, scope: "account.verify", purpose: "Account existence verification", allowedFields: ["account_exists"], status: "active", validFrom: new Date(Date.now()-1000), createdBy: adminId });
  const authorization = await InstitutionalAuthorization.create({ partnerId: partner._id, subjectUserId: targetId, scopes: ["account.verify"], purpose: "Account existence verification", basis: "subject_consent", status: "active", createdBy: targetId });
  const access = await InstitutionalAccessRequest.create({ requestRef: "SIM-TEST-REVOCATION", partnerId: partner._id, requestedBy: ownerId, targetUserId: targetId, scope: "account.verify", purpose: "Account existence verification", authorizationId: authorization._id, status: "approved" });
  await request(app).post(`/api/institutional/admin/requests/${access._id}/review`).set(auth(ownerId)).send({ decision: "approved", reason: "Self approval attempt" }).expect(403);
  await request(app).post(`/api/institutional/authorizations/${authorization._id}/revoke`).set(auth(targetId)).send({}).expect(200);
  await request(app).post(`/api/institutional/admin/requests/${access._id}/execute`).set(auth(adminId, "admin")).send({}).expect(403);
  const unchanged = await InstitutionalAccessRequest.findById(access._id).lean() as any;
  expect(unchanged.status).toBe("approved");
 });
 it("expires agreements, grants, authorizations and pending requests and records enforcement", async () => {
  const partner = await InstitutionalPartner.create({ legalName: "Expiry Institution", category: "corporate", country: "KE", jurisdiction: "KE", createdBy: ownerId, ownerUserIds: [ownerId], memberUserIds: [ownerId], verificationStatus: "verified", verificationExpiresAt: new Date(Date.now() + 86400000 * 365), status: "active" });
  const agreement = await InstitutionalAgreement.create({ partnerId: partner._id, title: "Expired Agreement", category: "data_sharing", documentReference: "private://expired", status: "active", effectiveAt: new Date(Date.now()-86400000), expiresAt: new Date(Date.now()-1000), createdBy: ownerId, institutionalSignatory: { name: "A", title: "B", signedAt: new Date() }, simtraceSignatory: { name: "C", title: "D", signedAt: new Date() } });
  const grant = await InstitutionalScopeGrant.create({ partnerId: partner._id, agreementId: agreement._id, scope: "account.verify", purpose: "Account existence verification", allowedFields: ["account_exists"], status: "active", validFrom: new Date(Date.now()-86400000), validUntil: new Date(Date.now()-1000), createdBy: ownerId });
  const authorization = await InstitutionalAuthorization.create({ partnerId: partner._id, subjectUserId: targetId, scopes: ["account.verify"], purpose: "Account existence verification", basis: "subject_consent", status: "active", expiresAt: new Date(Date.now()-1000), createdBy: targetId });
  const access = await InstitutionalAccessRequest.create({ requestRef: "SIM-TEST-EXPIRE", partnerId: partner._id, requestedBy: ownerId, targetUserId: targetId, scope: "account.verify", purpose: "Account existence verification", authorizationId: authorization._id, status: "approved", expiresAt: new Date(Date.now()-1000) });
  const result = await runInstitutionalExpirySweep();
  expect(result.expiredAgreements).toBeGreaterThanOrEqual(1);
  expect((await InstitutionalAgreement.findById(agreement._id))?.status).toBe("expired");
  expect((await InstitutionalScopeGrant.findById(grant._id))?.status).toBe("expired");
  expect((await InstitutionalAuthorization.findById(authorization._id))?.status).toBe("expired");
  expect((await InstitutionalAccessRequest.findById(access._id))?.status).toBe("expired");
 });

 it("supports request drafts, information supplements and independent emergency post-event review", async () => {
  const partner = await InstitutionalPartner.create({ legalName: "Emergency Workflow Institution", category: "corporate", country: "KE", jurisdiction: "KE", createdBy: ownerId, ownerUserIds: [ownerId], memberUserIds: [ownerId], verificationStatus: "verified", verificationExpiresAt: new Date(Date.now() + 86400000 * 365), status: "active" });
  const emergencyVerificationRef = await cleanInstitutionalEvidence(partner._id, ownerId, "institution_registration"); partner.verificationEvidence = [{ reference: emergencyVerificationRef, documentType: "registration", submittedAt: new Date() }]; await partner.save();
  await InstitutionalMember.create({ partnerId: partner._id, userId: ownerId, role: "owner", status: "active", invitedBy: ownerId });
  const emergencyAgreementRef = await cleanInstitutionalEvidence(partner._id, ownerId, "agreement"); const emergencyInstitutionSignature = await cleanInstitutionalEvidence(partner._id, ownerId, "signature"); const emergencySimtraceSignature = await cleanInstitutionalEvidence(partner._id, adminId, "signature");
  const agreement = await InstitutionalAgreement.create({ partnerId: partner._id, title: "Emergency workflow agreement", category: "data_sharing", documentReference: emergencyAgreementRef, permittedPurposes: ["Account existence verification"], status: "active", effectiveAt: new Date(Date.now()-1000), expiresAt: new Date(Date.now()+86400000*30), createdBy: adminId, institutionalSignatory: { name: "A", title: "B", evidenceReference: emergencyInstitutionSignature, signedAt: new Date() }, simtraceSignatory: { name: "C", title: "D", evidenceReference: emergencySimtraceSignature, signedAt: new Date() } });
  await InstitutionalScopeGrant.create({ partnerId: partner._id, agreementId: agreement._id, scope: "account.verify", purpose: "Account existence verification", allowedFields: ["account_exists"], status: "active", validFrom: new Date(Date.now()-1000), createdBy: adminId, maxRequestsPerDay: 20 });
  const emergencyLegalEvidenceRef = await cleanInstitutionalEvidence(partner._id, ownerId, "legal_authority");
  const authority = await InstitutionalLegalAuthority.create({ partnerId: partner._id, submittedBy: ownerId, targetUserId: targetId, authorityType: "emergency_basis", issuingAuthority: "Authorized emergency authority", referenceNumber: "EMG-TEST-01", jurisdiction: "KE", scopeDescription: "Emergency account verification", authorizedScopes: ["account.verify"], evidenceReference: emergencyLegalEvidenceRef, verificationStatus: "verified", reviewedBy: admin2Id, reviewedAt: new Date() });
  const consent = await InstitutionalAuthorization.create({ partnerId: partner._id, subjectUserId: targetId, scopes: ["account.verify"], purpose: "Account existence verification", basis: "subject_consent", status: "active", createdBy: targetId });
  const draft = await request(app).post(`/api/institutional/partners/${partner._id}/requests/drafts`).set(auth(ownerId)).send({ targetUserId: targetId, scope: "account.verify", purpose: "Account existence verification", authorizationId: String(consent._id), urgency: "routine" }).expect(201);
  expect(draft.body.request.status).toBe("draft");
  await request(app).post(`/api/institutional/requests/${draft.body.request._id}/submit`).set(auth(ownerId)).send({}).expect(200);
  await request(app).post(`/api/institutional/admin/requests/${draft.body.request._id}/review`).set(auth(adminId, "admin")).send({ decision: "more_information_required", reason: "Provide one more evidence reference" }).expect(200);
  const requestEvidenceRef = await cleanInstitutionalEvidence(partner._id, ownerId, "request_supporting");
  await request(app).post(`/api/institutional/requests/${draft.body.request._id}/supplement`).set(auth(ownerId)).send({ evidenceReferences: [requestEvidenceRef] }).expect(200);
  const emergency = await request(app).post(`/api/institutional/partners/${partner._id}/requests`).set(auth(ownerId)).send({ targetUserId: targetId, scope: "account.verify", purpose: "Account existence verification", legalAuthorityId: String(authority._id), urgency: "emergency" }).expect(201);
  await request(app).post(`/api/institutional/admin/requests/${emergency.body.request._id}/review`).set(auth(adminId, "admin")).send({ decision: "approved", reason: "Verified emergency basis and scope" }).expect(200);
  await request(app).post(`/api/institutional/admin/requests/${emergency.body.request._id}/execute`).set(auth(adminId, "admin")).send({}).expect(200);
  const completed = await InstitutionalAccessRequest.findById(emergency.body.request._id).lean() as any;
  expect(completed.postEventReviewStatus).toBe("pending");
  await request(app).post(`/api/institutional/admin/requests/${emergency.body.request._id}/post-event-review`).set(auth(admin2Id, "admin")).send({ decision: "reviewed", notes: "Independent post-event review completed; disclosed field was minimal." }).expect(200);
  expect((await InstitutionalAccessRequest.findById(emergency.body.request._id))?.postEventReviewStatus).toBe("reviewed");
 });

 it("tracks data-subject privacy requests and security incident response without automatic destructive actions", async () => {
  const privacy = await request(app).post("/api/institutional/privacy/requests").set(auth(targetId)).send({ caseType: "data_deletion", description: "Please review my request to delete the personal data associated with this account.", requestedAction: "Assess eligibility and record a deletion response", dataCategories: ["account_profile"] }).expect(201);
  expect(privacy.body.case.status).toBe("submitted");
  await request(app).post(`/api/institutional/admin/compliance/cases/${privacy.body.case._id}/review`).set(auth(adminId, "admin")).send({ status: "more_information_required", notes: "Please provide the data categories and context needed to assess this request." }).expect(200);
  await request(app).post(`/api/institutional/privacy/requests/${privacy.body.case._id}/supplement`).set(auth(targetId)).send({ response: "The request concerns my account profile." }).expect(200);
  await request(app).post(`/api/institutional/admin/compliance/cases/${privacy.body.case._id}/review`).set(auth(adminId, "admin")).send({ status: "approved", notes: "Request reviewed; deletion eligibility assessed under applicable retention and legal obligations." }).expect(200);
  await request(app).post(`/api/institutional/admin/compliance/cases/${privacy.body.case._id}/resolve`).set(auth(admin2Id, "admin")).send({ resolution: "fulfilled", notes: "The approved deletion workflow was completed by the authorized data operations process.", resolutionReference: "private://privacy/deletion-evidence-01" }).expect(200);
  const mine = await request(app).get("/api/institutional/privacy/requests/mine").set(auth(targetId)).expect(200);
  expect(mine.body.cases[0].status).toBe("resolved");
  const incident = await request(app).post("/api/institutional/admin/security/incidents").set(auth(adminId, "admin")).send({ caseType: "personal_data_breach", description: "A suspected unauthorized access event was detected in an institutional integration environment.", severity: "high", breachRole: "data_controller", discoveredAt: new Date().toISOString(), dataCategories: ["integration_metadata"], containmentActions: ["Disable the affected integration credential pending review"] }).expect(201);
  expect(new Date(incident.body.incident.regulatoryDueAt).getTime()).toBeGreaterThan(Date.now() + 70 * 3600000);
  await request(app).patch(`/api/institutional/admin/security/incidents/${incident.body.incident._id}`).set(auth(admin2Id, "admin")).send({ status: "contained", notes: "Affected integration has been disabled and logs preserved.", regulatoryNotificationStatus: "required" }).expect(200);
  await request(app).patch(`/api/institutional/admin/security/incidents/${incident.body.incident._id}`).set(auth(admin2Id, "admin")).send({ status: "closed", notes: "Regulator notification submitted and evidence archived.", regulatoryNotificationStatus: "submitted", regulatoryNotificationReference: "private://odpc/notification-reference-01" }).expect(200);
 });

});
