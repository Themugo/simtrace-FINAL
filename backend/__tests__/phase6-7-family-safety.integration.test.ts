import { afterAll, beforeAll, describe, expect, it } from "vitest";
import mongoose from "mongoose";
import jwt from "jsonwebtoken";
import request from "supertest";
import { MongoMemoryServer } from "mongodb-memory-server";
import { User } from "../db/index.js";
import { createApp } from "../src/app.js";
import { Family, FamilyMembership, FamilyConsent, FamilyAccessAudit, FamilyCheckIn, FamilyRelationshipSlot } from "../src/models/familySafety.model.js";
import { NotificationOutbox } from "../src/models/notificationOutbox.model.js";
import { NotificationModel } from "../src/models/notification.model.js";
import { runNotificationWorkerOnce, runFamilyCheckInPromptSweep, runFamilyCheckInSweep, runFamilyCheckInEscalationSweep, runFamilyConsentExpirySweep } from "../src/workers/notification.worker.js";

let mongo: MongoMemoryServer;
const app = createApp();
let ownerId = "";
let memberId = "";
const secret = process.env.JWT_SECRET || "test-secret-key";
const token = (userId: string) => jwt.sign({ userId, role: "user", tokenVersion: 0 }, secret, { expiresIn: "1h" });

describe("SIMTRACE Phase 6/7 family safety and notification integration", () => {
  beforeAll(async () => {
    mongo = await MongoMemoryServer.create();
    await mongoose.connect(mongo.getUri());
    const owner = await User.create({ name: "Family Owner", email: "owner@example.invalid", passwordHash: "test-only" });
    const member = await User.create({ name: "Family Member", email: "member@example.invalid", passwordHash: "test-only" });
    ownerId = String(owner._id); memberId = String(member._id);
  });

  afterAll(async () => { await mongoose.disconnect(); await mongo.stop(); });

  it("creates a family and requires authenticated invitee acceptance before activating an adult relationship", async () => {
    const created = await request(app).post("/api/family-safety/families").set("Authorization", `Bearer ${token(ownerId)}`).send({ name: "Test Family" }).expect(201);
    const familyId = String(created.body.family._id);
    const invitation = await request(app).post(`/api/family-safety/families/${familyId}/invitations`)
      .set("Authorization", `Bearer ${token(ownerId)}`)
      .send({ inviteeUserId: memberId, role: "adult_member", purpose: "Voluntary safety check-ins", permissions: ["receive_checkin_alerts", "receive_safety_alerts"] }).expect(201);
    expect(invitation.body.invitation.status).toBe("pending");
    expect(await FamilyMembership.countDocuments({ familyId, userId: memberId, status: "active" })).toBe(0);
    const pending = await request(app).get("/api/family-safety/invitations/pending").set("Authorization", `Bearer ${token(memberId)}`).expect(200);
    expect(pending.body.invitations).toHaveLength(1);
    const accepted = await request(app).post(`/api/family-safety/invitations/${invitation.body.invitation.id}/respond`)
      .set("Authorization", `Bearer ${token(memberId)}`).send({ decision: "accept", consentVersion: "1.0" }).expect(200);
    expect(accepted.body.status).toBe("active");
    expect(await FamilyConsent.countDocuments({ familyId, userId: memberId, grantedToUserId: ownerId, status: "active" })).toBe(1);
    await request(app).patch(`/api/family-safety/memberships/${accepted.body.membershipId}/permissions`)
      .set("Authorization", `Bearer ${token(memberId)}`)
      .send({ permissions: ["receive_checkin_alerts", "view_location"] }).expect(403);
    const unchangedMembership = await FamilyMembership.findById(accepted.body.membershipId).lean() as any;
    expect(unchangedMembership.permissions).toEqual([]);
    expect(await FamilyAccessAudit.countDocuments({ action: "family.consent_granted" })).toBe(1);
    expect(await NotificationOutbox.countDocuments({ eventType: "family.invitation" })).toBe(1);
  });

  it("prevents a trusted-contact recipient from expanding permissions beyond the subject's consent", async () => {
    const family = await Family.create({ name: "Recipient Permission Family", createdBy: ownerId });
    await FamilyMembership.create({ familyId: family._id, userId: ownerId, role: "owner", status: "active", permissions: ["receive_checkin_alerts", "view_location", "manage_dependent_safety"] });
    const invitation = await request(app).post(`/api/family-safety/families/${String(family._id)}/invitations`)
      .set("Authorization", `Bearer ${token(ownerId)}`)
      .send({ inviteeUserId: memberId, role: "trusted_contact", purpose: "Receive authorized safety check-in notifications", permissions: ["receive_checkin_alerts"] }).expect(201);
    const accepted = await request(app).post(`/api/family-safety/invitations/${invitation.body.invitation.id}/respond`)
      .set("Authorization", `Bearer ${token(memberId)}`).send({ decision: "accept" }).expect(200);
    await request(app).patch(`/api/family-safety/memberships/${accepted.body.membershipId}/permissions`)
      .set("Authorization", `Bearer ${token(memberId)}`)
      .send({ permissions: ["receive_checkin_alerts", "view_location"] }).expect(403);
    const membership = await FamilyMembership.findById(accepted.body.membershipId).lean() as any;
    expect(membership.permissions).toEqual(["receive_checkin_alerts"]);
  });

  it("keeps guardian/dependent relationships pending review with no active permissions", async () => {
    const family = await Family.create({ name: "Safeguarding Family", createdBy: ownerId });
    await FamilyMembership.create({ familyId: family._id, userId: ownerId, role: "owner", status: "active", permissions: ["manage_dependent_safety", "receive_checkin_alerts"] });
    const invitation = await request(app).post(`/api/family-safety/families/${String(family._id)}/invitations`)
      .set("Authorization", `Bearer ${token(ownerId)}`)
      .send({ inviteeUserId: memberId, role: "dependent", purpose: "Guardian-authorized child safety workflow", permissions: ["receive_checkin_alerts", "view_location"] }).expect(201);
    const response = await request(app).post(`/api/family-safety/invitations/${invitation.body.invitation.id}/respond`)
      .set("Authorization", `Bearer ${token(memberId)}`).send({ decision: "accept" }).expect(200);
    expect(response.body.status).toBe("pending_review");
    const membership = await FamilyMembership.findOne({ familyId: family._id, userId: memberId }).lean() as any;
    expect(membership.permissions).toEqual([]);
    expect(await FamilyConsent.countDocuments({ familyId: family._id, status: "pending_review" })).toBe(1);
  });

  it("rechecks active membership and explicit subject consent before queued family notifications are delivered", async () => {
    await NotificationOutbox.deleteMany({});
    await NotificationModel.deleteMany({});
    const family = await Family.create({ name: "Revocation Family", createdBy: ownerId });
    const membership = await FamilyMembership.create({ familyId: family._id, userId: memberId, role: "guardian", status: "active", permissions: ["receive_checkin_alerts"] });
    const consent = await FamilyConsent.create({ familyId: family._id, userId: ownerId, grantedToUserId: memberId, relationship: "guardian", purpose: "Safety alerts", permissions: ["receive_checkin_alerts"], authorizationMethod: "authenticated_explicit_acceptance", status: "revoked", revokedAt: new Date(), revokedBy: ownerId });
    await NotificationOutbox.create({
      eventId: "phase67-revoked-recipient-test", eventType: "family.checkin_missed", source: "test", severity: "warning",
      recipients: [memberId], title: "Missed check-in", message: "A test check-in reminder", notificationType: "SECURITY_ALERT",
      requiresAcknowledgement: false, status: "pending", attempts: 0, maxAttempts: 3, nextAttemptAt: new Date(),
      payload: { familyAuthorization: { familyId: String(family._id), subjectUserId: ownerId, requiredPermission: "receive_checkin_alerts" } },
    });
    await runNotificationWorkerOnce();
    expect(await NotificationModel.countDocuments({ eventId: `phase67-revoked-recipient-test:${memberId}` })).toBe(0);
    expect(await FamilyMembership.findById(membership._id)).toBeTruthy();
    expect(await FamilyConsent.findById(consent._id)).toBeTruthy();
  });
  it("enforces two active guardians per person and two active dependants per guardian", async () => {
    const person = await User.create({ name: "Capacity Person", email: "capacity-person@example.invalid", passwordHash: "test-only" });
    const guardianA = await User.create({ name: "Guardian A", email: "guardian-a@example.invalid", passwordHash: "test-only" });
    const guardianB = await User.create({ name: "Guardian B", email: "guardian-b@example.invalid", passwordHash: "test-only" });
    const guardianC = await User.create({ name: "Guardian C", email: "guardian-c@example.invalid", passwordHash: "test-only" });
    const family = await Family.create({ name: "Guardian Capacity Family", createdBy: String(person._id) });
    await FamilyMembership.create({ familyId: family._id, userId: String(person._id), role: "owner", status: "active", permissions: ["manage_dependent_safety"] });

    for (const guardian of [guardianA, guardianB]) {
      const consent = await FamilyConsent.create({ familyId: family._id, userId: String(person._id), grantedToUserId: String(guardian._id), relationship: "guardian", purpose: "Approved family safeguarding relationship", permissions: ["receive_checkin_alerts"], authorizationMethod: "verified_guardian_review", status: "active", expiresAt: new Date(Date.now() + 86400000) });
      await FamilyMembership.create({ familyId: family._id, userId: String(guardian._id), role: "guardian", status: "active", permissions: ["receive_checkin_alerts"], consentId: consent._id });
    }

    await request(app).post(`/api/family-safety/families/${String(family._id)}/invitations`)
      .set("Authorization", `Bearer ${token(String(person._id))}`)
      .send({ inviteeUserId: String(guardianC._id), role: "guardian", purpose: "Request an additional trusted guardian relationship", permissions: ["receive_checkin_alerts"] }).expect(400);

    const guardian = await User.create({ name: "Guardian With Dependants", email: "guardian-dependants@example.invalid", passwordHash: "test-only" });
    const dependantA = await User.create({ name: "Dependant A", email: "dependant-a@example.invalid", passwordHash: "test-only" });
    const dependantB = await User.create({ name: "Dependant B", email: "dependant-b@example.invalid", passwordHash: "test-only" });
    const dependantC = await User.create({ name: "Dependant C", email: "dependant-c@example.invalid", passwordHash: "test-only" });
    const dependantFamily = await Family.create({ name: "Dependant Capacity Family", createdBy: String(guardian._id) });
    await FamilyMembership.create({ familyId: dependantFamily._id, userId: String(guardian._id), role: "owner", status: "active", permissions: ["manage_dependent_safety"] });
    for (const dependant of [dependantA, dependantB]) {
      const consent = await FamilyConsent.create({ familyId: dependantFamily._id, userId: String(dependant._id), grantedToUserId: String(guardian._id), relationship: "guardian", purpose: "Approved guardian relationship for dependent safety", permissions: ["receive_checkin_alerts"], authorizationMethod: "verified_guardian_review", status: "active", expiresAt: new Date(Date.now() + 86400000) });
      await FamilyMembership.create({ familyId: dependantFamily._id, userId: String(dependant._id), role: "dependent", status: "active", permissions: [], consentId: consent._id });
    }
    await request(app).post(`/api/family-safety/families/${String(dependantFamily._id)}/invitations`)
      .set("Authorization", `Bearer ${token(String(guardian._id))}`)
      .send({ inviteeUserId: String(dependantC._id), role: "dependent", purpose: "Request an additional dependent relationship", permissions: ["receive_checkin_alerts"] }).expect(400);
  });

  it("expires family consent through the worker and records enforcement", async () => {
    const family = await Family.create({ name: "Consent Expiry Family", createdBy: ownerId });
    const consent = await FamilyConsent.create({
      familyId: family._id, userId: ownerId, grantedToUserId: memberId, relationship: "guardian", relationshipRole: "guardian",
      purpose: "Time-limited family safety sharing", permissions: ["receive_checkin_alerts", "view_location"],
      authorizationMethod: "verified_guardian_review", status: "active", expiresAt: new Date(Date.now() - 60000),
    });
    const membership = await FamilyMembership.create({ familyId: family._id, userId: memberId, role: "guardian", status: "active", permissions: ["receive_checkin_alerts"], consentId: consent._id });
    await FamilyRelationshipSlot.create({ kind: "guardian_for_person", userId: ownerId, slot: 0, membershipId: membership._id, consentId: consent._id });
    await runFamilyConsentExpirySweep();
    const updated = await FamilyConsent.findById(consent._id).lean() as any;
    const expiredMembership = await FamilyMembership.findById(membership._id).lean() as any;
    expect(updated.status).toBe("expired");
    expect(updated.expiryEnforcedAt).toBeTruthy();
    expect(expiredMembership.status).toBe("revoked");
    expect(await FamilyRelationshipSlot.countDocuments({ membershipId: membership._id })).toBe(0);
  });

  it("sends a missed-check-in reminder, allows guardian acknowledgement, and escalates only when unacknowledged", async () => {
    const family = await Family.create({ name: "Check-in Family", createdBy: ownerId });
    await FamilyMembership.create({ familyId: family._id, userId: ownerId, role: "owner", status: "active", permissions: ["receive_checkin_alerts", "manage_dependent_safety"] });
    await FamilyMembership.create({ familyId: family._id, userId: memberId, role: "guardian", status: "active", permissions: ["receive_checkin_alerts"] });
    await FamilyConsent.create({
      familyId: family._id, userId: ownerId, grantedToUserId: memberId, relationship: "guardian",
      purpose: "Safety check-in notifications", permissions: ["receive_checkin_alerts"], authorizationMethod: "verified_guardian_review",
      status: "active", expiresAt: new Date(Date.now() + 30 * 86400000),
    });

    const acknowledged = await FamilyCheckIn.create({
      familyId: family._id, subjectUserId: ownerId, createdBy: ownerId, recipientUserIds: [memberId],
      title: "Arrival confirmation", expectedAt: new Date(Date.now() - 20 * 60000), gracePeriodMinutes: 0,
      escalationAfterMinutes: 5, status: "scheduled",
    });
    await runFamilyCheckInPromptSweep();
    expect(await NotificationOutbox.countDocuments({ eventId: `family-checkin-prompt:${String(acknowledged._id)}` })).toBe(1);
    await runFamilyCheckInSweep();
    expect((await FamilyCheckIn.findById(acknowledged._id))?.status).toBe("missed");
    await request(app).post(`/api/family-safety/check-ins/${String(acknowledged._id)}/acknowledge`)
      .set("Authorization", `Bearer ${token(memberId)}`).send({}).expect(200);
    await runFamilyCheckInEscalationSweep();
    expect(await NotificationOutbox.countDocuments({ eventType: "family.checkin_escalated", "payload.checkInId": String(acknowledged._id) })).toBe(0);

    const escalated = await FamilyCheckIn.create({
      familyId: family._id, subjectUserId: ownerId, createdBy: ownerId, recipientUserIds: [memberId],
      title: "Return-home confirmation", expectedAt: new Date(Date.now() - 40 * 60000), gracePeriodMinutes: 0,
      escalationAfterMinutes: 5, status: "scheduled",
    });
    await runFamilyCheckInSweep();
    await runFamilyCheckInEscalationSweep();
    expect((await FamilyCheckIn.findById(escalated._id))?.escalatedAt).toBeTruthy();
    expect(await NotificationOutbox.countDocuments({ eventType: "family.checkin_escalated", "payload.checkInId": String(escalated._id) })).toBe(1);
  });

});
