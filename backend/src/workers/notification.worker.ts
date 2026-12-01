import { randomUUID } from "node:crypto";
import { NotificationOutbox } from "../models/notificationOutbox.model.js";
import { NotificationModel } from "../models/notification.model.js";
import { NotificationPreference } from "../models/notificationPreference.model.js";
import { NotificationDelivery } from "../models/notificationDelivery.model.js";
import { User } from "../../db/index.js";
import { sendEmail, sendSms, sendPushToTokens } from "../services/notificationProviders.service.js";
import { PushDeviceToken } from "../models/pushDeviceToken.model.js";
import { PushTicket } from "../models/pushTicket.model.js";
import { getExpoPushReceipts } from "../services/notificationProviders.service.js";
import { logger } from "../config/logger.js";
import { enqueueNotification } from "../services/notification.service.js";
import { emitUserNotification } from "../websocket/socket.server.js";
import { FamilyMembership, FamilyCheckIn, FamilyConsent, FamilyAccessAudit, FamilyRelationshipSlot } from "../models/familySafety.model.js";
import { LocationConsent, TrackingSession } from "../models/location.model.js";
import { Types } from "mongoose";
import { InstitutionalPartner, InstitutionalMember, InstitutionalAgreement, InstitutionalScopeGrant, InstitutionalAuthorization, InstitutionalLegalAuthority, InstitutionalAccessRequest, InstitutionalComplianceCase, InstitutionalAuditEvent } from "../models/institutional.model.js";

let timer: NodeJS.Timeout | undefined; let escalationTimer: NodeJS.Timeout | undefined; let familyCheckInTimer: NodeJS.Timeout | undefined; let institutionalExpiryTimer: NodeJS.Timeout | undefined; let pushReceiptTimer:NodeJS.Timeout|undefined; let running = false;
function priority(severity: string): "low" | "medium" | "high" | "critical" { return severity === "critical" ? "critical" : severity === "error" ? "high" : severity === "warning" ? "medium" : "low"; }
function preferenceCategory(eventType: string): string {
  if (eventType.startsWith("institutional.")) return "institutional_governance";
  if (eventType.startsWith("family.")) return "family_safety";
  if (eventType.startsWith("recovery.")) return "recovery_update";
  if (eventType.startsWith("evidence.") || eventType.includes("security")) return "fraud_pattern";
  if (eventType.startsWith("device.")) return "theft_report";
  if (eventType.includes("sim_swap")) return "sim_swap";
  if (eventType.includes("location")) return "location_jump";
  if (eventType.includes("blacklist")) return "blacklist_ping";
  return "theft_report";
}
function inQuietHours(pref: any): boolean {
  if (!pref?.quietHours?.enabled) return false;
  try {
    const now = new Date(); const parts = new Intl.DateTimeFormat("en-GB", { timeZone: pref.quietHours.timezone || "Africa/Nairobi", hour: "2-digit", minute: "2-digit", hourCycle: "h23" }).format(now).split(":").map(Number);
    const current = parts[0] * 60 + parts[1]; const [sh, sm] = String(pref.quietHours.start || "22:00").split(":").map(Number); const [eh, em] = String(pref.quietHours.end || "07:00").split(":").map(Number);
    const start = sh * 60 + sm; const end = eh * 60 + em; return start <= end ? current >= start && current < end : current >= start || current < end;
  } catch { return false; }
}
async function deliverChannel(event: any, userId: string, channel: "email" | "sms" | "push", pref: any, notificationId?:string) {
  const key = `${event.eventId}:${userId}:${channel}`;
  let delivery = await NotificationDelivery.findOne({ deliveryKey: key });
  if (delivery?.status === "accepted" || delivery?.status === "unconfigured") return;
  if (!delivery) {
    try { delivery = await NotificationDelivery.create({ deliveryKey: key, eventId: event.eventId, userId, channel, status: "pending" }); }
    catch (e: any) { if (e?.code !== 11000) throw e; delivery = await NotificationDelivery.findOne({ deliveryKey: key }); }
  }
  if (!delivery) throw new Error("delivery_record_unavailable");
  delivery.attempts += 1; delivery.updatedAt = new Date();
  let result:any;
  if(channel==="email") result=await sendEmail(userId,event.title,event.message);
  else if(channel==="sms") result=await sendSms(userId,`${event.title}: ${event.message}`);
  else {
    const tokens=await PushDeviceToken.find({userId,status:"active"}).select("token").lean();
    result=await sendPushToTokens({
      tokens:tokens.map((t:any)=>String(t.token)),title:event.title,
      notificationId:notificationId||event.eventId,eventType:event.eventType,resourceUrl:event.resourceUrl,
    });
    if(result.invalidTokens?.length) await PushDeviceToken.updateMany({token:{$in:result.invalidTokens}},{$set:{status:"invalid",updatedAt:new Date()}});
    for(const ticket of result.tickets||[]) if(ticket.ticketId&&ticket.token) {
      await PushTicket.updateOne({ticketId:ticket.ticketId},{
        $setOnInsert:{ticketId:ticket.ticketId,token:ticket.token,userId,notificationId:notificationId||event.eventId,status:"accepted",attempts:0,nextCheckAt:new Date(Date.now()+15*60*1000)},
      },{upsert:true});
    }
    result.providerId=result.providerIds?.[0];
  }
  delivery.status = result.status; delivery.providerId = result.providerId; delivery.lastError = result.reason; await delivery.save();
  if (result.status === "failed") throw new Error(`${channel}:${result.reason || "provider_failed"}`);
  // 'accepted' means provider accepted the request, not handset/mailbox delivery.
  void pref;
}

async function processOutbox(record: any) {
  for (const userId of record.recipients as string[]) {
    // Re-authorize every family recipient at delivery time. A revoked or
    // expired consent cannot be bypassed by a notification already in the outbox.
    const familyAuthorization = (record.payload as any)?.familyAuthorization;
    if (familyAuthorization) {
      const [membership, consent]: any[] = await Promise.all([
        FamilyMembership.findOne({
          familyId: familyAuthorization.familyId,
          userId,
          status: "active",
          permissions: familyAuthorization.requiredPermission,
        }).lean(),
        FamilyConsent.findOne({
          familyId: familyAuthorization.familyId,
          userId: familyAuthorization.subjectUserId,
          grantedToUserId: userId,
          status: "active",
          expiresAt: { $gt: new Date() },
          permissions: familyAuthorization.requiredPermission,
        }).lean(),
      ]);
      if (!membership || !consent) continue;
    }
    const [pref, user] = await Promise.all([
      NotificationPreference.findOne({ userId }).lean(), User.findById(userId).select("email phone emailVerified phoneVerified").lean(),
    ]);
    if (!user) continue;
    const alertKey = preferenceCategory(record.eventType);
    const allowedByCategory = Boolean((pref as any)?.alertTypes?.[alertKey] ?? true);
    const mandatory = record.severity === "critical";
    if (!allowedByCategory && !mandatory) continue;
    const notificationKey = `${record.eventId}:${userId}`;
    const inserted: any = await NotificationModel.findOneAndUpdate({ userId, eventId: notificationKey }, { $setOnInsert: {
      userId, organizationId: record.organizationId, type: record.notificationType, title: record.title, message: record.message, priority: priority(record.severity), read: false,
      eventId: notificationKey, eventType: record.eventType, resourceUrl: record.resourceUrl, requiresAcknowledgement: record.requiresAcknowledgement, escalationRole: record.escalationRole,
      escalationAt: record.requiresAcknowledgement && record.escalationAfterSeconds ? new Date(Date.now() + record.escalationAfterSeconds * 1000) : undefined,
    } }, { upsert: true, new: true, includeResultMetadata: true });
    if (inserted?.lastErrorObject?.upserted && inserted.value) emitUserNotification(userId, { id: String(inserted.value._id), title: inserted.value.title, message: inserted.value.message, priority: inserted.value.priority, createdAt: new Date(inserted.value.createdAt).toISOString() });
    const quiet = inQuietHours(pref) && !mandatory;
    const channels = (pref as any)?.channels || { inApp: true, email: true, sms: false, push:false };
    const notificationId=String(inserted?.value?._id||inserted?._id||"");
    if (!quiet && channels.email && user.emailVerified) await deliverChannel(record, userId, "email", pref,notificationId);
    if (!quiet && channels.sms && user.phoneVerified) await deliverChannel(record, userId, "sms", pref,notificationId);
    if (!quiet && channels.push) await deliverChannel(record, userId, "push", pref,notificationId);
  }
}


export async function runPushReceiptSweep() {
  const due=await PushTicket.find({status:"accepted",nextCheckAt:{$lte:new Date()}}).sort({nextCheckAt:1}).limit(100).lean();
  if(!due.length) return {scanned:0,providerAccepted:0,failed:0,pending:0};
  const receipts=await getExpoPushReceipts(due.map((t:any)=>String(t.ticketId)));
  const result={scanned:due.length,providerAccepted:0,failed:0,pending:0};
  for(const ticket of due as any[]) {
    const receipt=receipts[String(ticket.ticketId)];
    if(!receipt) {
      const age=Date.now()-new Date(ticket.createdAt).getTime();
      if(age>48*60*60*1000) {
        await PushTicket.updateOne({_id:ticket._id,status:"accepted"},{$set:{status:"expired",lastCheckedAt:new Date(),nextCheckAt:null,lastError:"EXPO_RECEIPT_EXPIRED"}});
        result.failed++;
      } else {
        await PushTicket.updateOne({_id:ticket._id,status:"accepted"},{$inc:{attempts:1},$set:{lastCheckedAt:new Date(),nextCheckAt:new Date(Date.now()+15*60*1000)}});
        result.pending++;
      }
      continue;
    }
    if(receipt.status==="ok") {
      await PushTicket.updateOne({_id:ticket._id,status:"accepted"},{$set:{status:"provider_accepted",lastCheckedAt:new Date(),nextCheckAt:null,lastError:null}});
      result.providerAccepted++;
    } else {
      const code=String(receipt.details?.error||receipt.message||"EXPO_PUSH_RECEIPT_ERROR");
      if(code==="DeviceNotRegistered") await PushDeviceToken.updateOne({token:ticket.token},{$set:{status:"invalid",updatedAt:new Date()}});
      await PushTicket.updateOne({_id:ticket._id,status:"accepted"},{$set:{status:"failed",lastCheckedAt:new Date(),nextCheckAt:null,lastError:code.slice(0,160)}});
      result.failed++;
    }
  }
  return result;
}


export async function runNotificationWorkerOnce() {
  if (running) return; running = true;
  try {
    const now = new Date();
    // Reclaim stale processing leases after worker crashes.
    await NotificationOutbox.updateMany({ status: "processing", lockedAt: { $lt: new Date(Date.now() - 120000) } }, { $set: { status: "pending" }, $unset: { lockedAt: 1, lockToken: 1 } });
    const record = await NotificationOutbox.findOneAndUpdate({ status: "pending", nextAttemptAt: { $lte: now } }, { $set: { status: "processing", lockedAt: now, lockToken: randomUUID() }, $inc: { attempts: 1 } }, { sort: { createdAt: 1 }, new: true });
    if (!record) return;
    const lockToken = record.lockToken;
    try {
      await processOutbox(record);
      await NotificationOutbox.updateOne({ _id: record._id, status: "processing", lockToken }, { $set: { status: "processed", processedAt: new Date() }, $unset: { lockedAt: 1, lockToken: 1, lastError: 1 } });
    } catch (error: any) {
      const attempts = record.attempts; const exhausted = attempts >= record.maxAttempts;
      const base = Math.min(60 * 60 * 1000, 1000 * (2 ** Math.min(attempts, 12))); const delay = Math.round(base * (0.8 + Math.random() * 0.4));
      await NotificationOutbox.updateOne({ _id: record._id, status: "processing", lockToken }, { $set: { status: exhausted ? "dead_letter" : "pending", nextAttemptAt: new Date(Date.now() + delay), lastError: String(error?.message || "processing_failed").slice(0, 500) }, $unset: { lockedAt: 1, lockToken: 1 } });
      logger.error({ eventId: record.eventId, attempts, exhausted, error: String(error?.message || error) }, "Notification outbox processing failed");
    }
  } finally { running = false; }
}

export async function runEscalationSweep() {
  const due = await NotificationModel.find({ requiresAcknowledgement: true, acknowledgedAt: { $exists: false }, escalationAt: { $lte: new Date() }, escalationSentAt: { $exists: false }, priority: "critical" }).limit(50).lean();
  for (const notification of due) {
    const escalationRoles = notification.escalationRole === "super_admin" ? ["super_admin"] : ["admin", "super_admin"];
    const reviewers = await User.find({ role: { $in: escalationRoles } }).select("_id").limit(25).lean();
    if (!reviewers.length) continue;
    const { enqueueNotification } = await import("../services/notification.service.js");
    await enqueueNotification({ eventType: "notification.escalation", source: "notification-worker", recipients: reviewers.map((u: any) => String(u._id)), title: "Unacknowledged critical SIMTRACE alert", message: `A critical alert requires review. Reference ${String(notification._id)}. Open the authorized alert inbox.`, severity: "critical", notificationType: "SECURITY_ALERT", idempotencyKey: `escalation:${String(notification._id)}` });
    await NotificationModel.updateOne({ _id: notification._id, escalationSentAt: { $exists: false } }, { $set: { escalationSentAt: new Date() } });
  }
}
export async function runFamilyConsentExpirySweep() {
  const now = new Date();
  const expired = await FamilyConsent.find({
    status: { $in: ["active", "expired"] },
    expiresAt: { $lte: now },
    expiryEnforcedAt: { $exists: false },
  }).limit(100);
  for (const consent of expired) {
    if (consent.status === "active") {
      const statusChange = await FamilyConsent.updateOne({
        _id: consent._id, status: "active", expiresAt: { $lte: now }, expiryEnforcedAt: { $exists: false },
      }, { $set: { status: "expired" } });
      if (!statusChange.modifiedCount) continue;
    }
    const expiredMembership: any = await FamilyMembership.findOne({ consentId: consent._id, status: "active" });
    if (expiredMembership) {
      expiredMembership.status = "revoked"; expiredMembership.permissions = []; expiredMembership.updatedAt = now;
      await expiredMembership.save();
      await FamilyRelationshipSlot.deleteOne({ membershipId: expiredMembership._id });
    }
    if (Types.ObjectId.isValid(consent.userId) && Types.ObjectId.isValid(consent.grantedToUserId)) {
      const rows = await LocationConsent.find({
        ownerId: new Types.ObjectId(consent.userId),
        recipientId: new Types.ObjectId(consent.grantedToUserId),
        purpose: "family_safety",
        status: "GRANTED",
      }).select("_id");
      const ids = rows.map((row: any) => row._id);
      if (ids.length) {
        await LocationConsent.updateMany({ _id: { $in: ids }, status: "GRANTED" }, {
          $set: { status: "EXPIRED", revokedAt: now },
          $push: { history: { state: "EXPIRED", at: now, reason: "Family consent expired" } },
        });
        await TrackingSession.updateMany({ consentId: { $in: ids }, status: { $in: ["ACTIVE", "PAUSED"] } }, {
          $set: { status: "EXPIRED", stoppedAt: now, stopReason: "Family consent expired" },
        });
      }
    }
    await FamilyCheckIn.updateMany({ familyId: consent.familyId, subjectUserId: consent.userId, status: { $in: ["scheduled", "missed"] } }, {
      $pull: { recipientUserIds: consent.grantedToUserId },
    });
    const enforced = await FamilyConsent.updateOne({ _id: consent._id, status: "expired", expiryEnforcedAt: { $exists: false } }, {
      $set: { expiryEnforcedAt: now },
    });
    if (enforced.modifiedCount) {
      await FamilyAccessAudit.create({
        familyId: consent.familyId, actorUserId: "system:family-consent-expiry",
        subjectUserId: consent.userId, action: "family.consent_expired", resourceId: String(consent._id),
      });
    }
  }
}

export async function runFamilyCheckInPromptSweep() {
  const now = new Date();
  const due = await FamilyCheckIn.find({ status: "scheduled", expectedAt: { $lte: now }, promptSentAt: { $exists: false } }).limit(100);
  for (const checkIn of due) {
    const { enqueueNotification } = await import("../services/notification.service.js");
    const result = await enqueueNotification({
      eventType: "family.checkin_prompt",
      source: "family-safety-worker",
      recipients: [String(checkIn.subjectUserId)],
      title: "Time for your family safety check-in",
      message: `Please confirm your safety for: ${checkIn.title}. If you need help, use the safety assistance options in SIMTRACE.`,
      severity: "info",
      notificationType: "SECURITY_ALERT",
      resourceUrl: "/guardian",
      idempotencyKey: `family-checkin-prompt:${String(checkIn._id)}`,
    });
    if (result.accepted) {
      await FamilyCheckIn.updateOne({ _id: checkIn._id, status: "scheduled", promptSentAt: { $exists: false } }, { $set: { promptSentAt: now } });
    }
  }
}

export async function runFamilyCheckInSweep() {
  const now = new Date();
  const due = await FamilyCheckIn.find({
    status: "scheduled",
    $expr: { $lte: ["$expectedAt", { $subtract: [now, { $multiply: ["$gracePeriodMinutes", 60000] }] }] },
  }).limit(100);
  for (const checkIn of due) {
    const recipients = await FamilyMembership.find({
      familyId: checkIn.familyId,
      userId: { $in: checkIn.recipientUserIds },
      status: "active",
      permissions: "receive_checkin_alerts",
    }).select("userId").lean();
    const authorizedRecipients = recipients.map((item: any) => String(item.userId)).filter((id: string) => id !== String(checkIn.subjectUserId));
    if (authorizedRecipients.length) {
      const { enqueueNotification } = await import("../services/notification.service.js");
      await enqueueNotification({
        eventType: "family.checkin_missed",
        source: "family-safety-worker",
        recipients: authorizedRecipients,
        title: "Missed family safety check-in",
        message: "A scheduled check-in was not confirmed before its grace period ended. This is not proof of an emergency; contact the family member to verify their safety.",
        severity: "warning",
        notificationType: "SECURITY_ALERT",
        requiresAcknowledgement: false,
        idempotencyKey: `family-checkin-missed:${String(checkIn._id)}`,
        payload: { familyAuthorization: { familyId: String(checkIn.familyId), subjectUserId: String(checkIn.subjectUserId), requiredPermission: "receive_checkin_alerts" }, checkInId: String(checkIn._id) },
      });
    }
    await FamilyCheckIn.updateOne({ _id: checkIn._id, status: "scheduled" }, { $set: { status: "missed" } });
  }
}

export async function runFamilyCheckInEscalationSweep() {
  const now = new Date();
  const candidates = await FamilyCheckIn.find({
    status: "missed",
    acknowledgedAt: { $exists: false },
    escalatedAt: { $exists: false },
    $expr: { $lte: ["$expectedAt", { $subtract: [now, { $multiply: [{ $add: ["$gracePeriodMinutes", "$escalationAfterMinutes"] }, 60000] }] }] },
  }).limit(100);
  for (const checkIn of candidates) {
    const recipients = await FamilyMembership.find({
      familyId: checkIn.familyId,
      userId: { $in: checkIn.recipientUserIds },
      status: "active",
      permissions: "receive_checkin_alerts",
    }).select("userId").lean();
    const authorizedRecipients = recipients.map((item: any) => String(item.userId)).filter((id: string) => id !== String(checkIn.subjectUserId));
    if (authorizedRecipients.length) {
      const { enqueueNotification } = await import("../services/notification.service.js");
      await enqueueNotification({
        eventType: "family.checkin_escalated",
        source: "family-safety-worker",
        recipients: authorizedRecipients,
        title: "Family safety check-in needs attention",
        message: "The missed check-in remains unacknowledged after its configured escalation period. Please contact the family member and verify their safety. A missed check-in alone does not establish an emergency.",
        severity: "critical",
        notificationType: "SECURITY_ALERT",
        idempotencyKey: `family-checkin-escalation:${String(checkIn._id)}`,
        payload: { familyAuthorization: { familyId: String(checkIn.familyId), subjectUserId: String(checkIn.subjectUserId), requiredPermission: "receive_checkin_alerts" }, checkInId: String(checkIn._id) },
      });
    }
    await FamilyCheckIn.updateOne({ _id: checkIn._id, status: "missed", acknowledgedAt: { $exists: false }, escalatedAt: { $exists: false } }, { $set: { escalatedAt: now } });
  }
}

export async function runInstitutionalExpirySweep(now = new Date()) {
  const expiredInvitations = await InstitutionalMember.find({ status: "invited", inviteExpiresAt: { $lte: now } }).select("_id partnerId userId").lean();
  for (const invitation of expiredInvitations) {
    await InstitutionalMember.updateOne({ _id: invitation._id, status: "invited" }, { $set: { status: "expired" } });
    await InstitutionalAuditEvent.create({ actorUserId: "system:institutional-expiry-worker", partnerId: invitation.partnerId, resourceType: "institutional_member", resourceId: String(invitation._id), action: "staff.invitation_expired", outcome: "recorded", metadata: { invitedUserId: invitation.userId }, occurredAt: now });
  }
  const expiredPartners: any[] = await InstitutionalPartner.find({ verificationStatus: "verified", verificationExpiresAt: { $lte: now }, status: { $ne: "terminated" } }).select("_id ownerUserIds createdBy").lean();
  for (const partner of expiredPartners) {
    await InstitutionalPartner.updateOne({ _id: partner._id, verificationStatus: "verified" }, { $set: { verificationStatus: "expired", status: "suspended", suspensionReason: "Institutional verification expired" } });
    await InstitutionalScopeGrant.updateMany({ partnerId: partner._id, status: "active" }, { $set: { status: "expired" } });
    await InstitutionalAccessRequest.updateMany({ partnerId: partner._id, status: { $in: ["submitted", "authorization_review", "legal_review", "approved"] } }, { $set: { status: "cancelled", decisionReason: "Institutional verification expired" } });
    await InstitutionalAuditEvent.create({ actorUserId: "system:institutional-expiry-worker", partnerId: partner._id, resourceType: "partner", resourceId: String(partner._id), action: "partner.verification_expired", outcome: "recorded", occurredAt: now });
    await enqueueNotification({ eventType: "institutional.verification_expired", source: "institutional-expiry-worker", recipients: [...new Set([...(partner.ownerUserIds || []), partner.createdBy].filter(Boolean))], title: "Institution verification expired", message: "Institutional verification has expired. Access scopes have been disabled pending renewed verification.", severity: "warning", resourceId: String(partner._id), resourceUrl: "/institutional", idempotencyKey: `institutional-verification-expired:${String(partner._id)}` });
  }
  const expiredAgreements = await InstitutionalAgreement.find({ status: { $in: ["active", "expiring"] }, expiresAt: { $lte: now } }).select("_id partnerId").lean();
  for (const agreement of expiredAgreements) {
    await InstitutionalAgreement.updateOne({ _id: agreement._id, status: { $in: ["active", "expiring"] } }, { $set: { status: "expired" } });
    await InstitutionalScopeGrant.updateMany({ agreementId: agreement._id, status: "active" }, { $set: { status: "expired" } });
    await InstitutionalAccessRequest.updateMany({ partnerId: agreement.partnerId, status: { $in: ["submitted", "authorization_review", "legal_review", "approved"] } }, { $set: { status: "cancelled", decisionReason: "Supporting agreement expired" } });
    await InstitutionalAuditEvent.create({ actorUserId: "system:institutional-expiry-worker", partnerId: agreement.partnerId, resourceType: "agreement", resourceId: String(agreement._id), action: "agreement.expired", outcome: "recorded", occurredAt: now });
    const partner: any = await InstitutionalPartner.findById(agreement.partnerId).select("ownerUserIds createdBy").lean();
    await enqueueNotification({ eventType: "institutional.agreement_expired", source: "institutional-expiry-worker", recipients: [...new Set([...(partner?.ownerUserIds || []), partner?.createdBy].filter((id): id is string => typeof id === "string" && id.length > 0))], title: "Institutional agreement expired", message: "An agreement has expired and its dependent access scopes have been disabled.", severity: "warning", resourceId: String(agreement._id), resourceUrl: "/institutional", idempotencyKey: `institutional-agreement-expired:${String(agreement._id)}` });
  }
  const expiredGrants = await InstitutionalScopeGrant.find({ status: "active", validUntil: { $lte: now } }).select("_id partnerId scope").lean();
  for (const grant of expiredGrants) {
    await InstitutionalScopeGrant.updateOne({ _id: grant._id, status: "active" }, { $set: { status: "expired" } });
    await InstitutionalAuditEvent.create({ actorUserId: "system:institutional-expiry-worker", partnerId: grant.partnerId, resourceType: "scope_grant", resourceId: String(grant._id), action: "scope.expired", outcome: "recorded", metadata: { scope: grant.scope }, occurredAt: now });
  }
  const expiredAuthorizations = await InstitutionalAuthorization.find({ status: "active", expiresAt: { $lte: now } }).select("_id partnerId subjectUserId").lean();
  for (const authorization of expiredAuthorizations) {
    await InstitutionalAuthorization.updateOne({ _id: authorization._id, status: "active" }, { $set: { status: "expired" } });
    await InstitutionalAccessRequest.updateMany({ authorizationId: authorization._id, status: { $in: ["submitted", "authorization_review", "legal_review", "approved"] } }, { $set: { status: "cancelled", decisionReason: "Subject authorization expired" } });
    await InstitutionalAuditEvent.create({ actorUserId: "system:institutional-expiry-worker", partnerId: authorization.partnerId, resourceType: "authorization", resourceId: String(authorization._id), action: "authorization.expired", outcome: "recorded", metadata: { subjectUserId: authorization.subjectUserId }, occurredAt: now });
    await enqueueNotification({ eventType: "institutional.authorization_expired", source: "institutional-expiry-worker", recipients: [authorization.subjectUserId], title: "Institutional authorization expired", message: "A time-limited institutional authorization has expired. No new access is permitted under that authorization.", severity: "info", resourceId: String(authorization._id), resourceUrl: "/institutional", idempotencyKey: `institutional-authorization-expired:${String(authorization._id)}` });
  }
  const expiredLegal = await InstitutionalLegalAuthority.find({ verificationStatus: "verified", expiresAt: { $lte: now } }).select("_id partnerId").lean();
  for (const authority of expiredLegal) {
    await InstitutionalLegalAuthority.updateOne({ _id: authority._id, verificationStatus: "verified" }, { $set: { verificationStatus: "expired" } });
    await InstitutionalAccessRequest.updateMany({ legalAuthorityId: authority._id, status: { $in: ["submitted", "authorization_review", "legal_review", "approved"] } }, { $set: { status: "cancelled", decisionReason: "Legal authority expired" } });
    await InstitutionalAuditEvent.create({ actorUserId: "system:institutional-expiry-worker", partnerId: authority.partnerId, resourceType: "legal_authority", resourceId: String(authority._id), action: "legal_authority.expired", outcome: "recorded", occurredAt: now });
  }
  const regulatoryDueCases = await InstitutionalComplianceCase.find({ caseType: "personal_data_breach", regulatoryDueAt: { $lte: now }, regulatoryAlertedAt: null, regulatoryNotificationStatus: { $in: ["not_assessed", "required"] } }).select("_id caseRef caseType partnerId severity regulatoryDueAt").lean();
  for (const item of regulatoryDueCases) {
    const superAdmins: any[] = await User.find({ role: "super_admin" }).select("_id").lean();
    const notification = await enqueueNotification({ eventType: "institutional.regulatory_deadline_alert", source: "institutional-expiry-worker", recipients: superAdmins.map(u => String(u._id)), title: "Regulatory breach notification deadline reached", message: "A personal-data breach has reached its tracked statutory notification deadline. Legal/compliance action is required immediately.", severity: "critical", resourceId: String(item._id), resourceUrl: "/admin/institutions", idempotencyKey: `institutional-regulatory-deadline:${String(item._id)}` });
    if (notification.accepted) {
      await InstitutionalComplianceCase.updateOne({ _id: item._id, regulatoryAlertedAt: null }, { $set: { regulatoryAlertedAt: now } });
      await InstitutionalAuditEvent.create({ actorUserId: "system:institutional-expiry-worker", partnerId: item.partnerId, resourceType: "compliance_case", resourceId: String(item._id), action: "security_incident.regulatory_deadline_alert", outcome: "recorded", metadata: { caseRef: item.caseRef, regulatoryDueAt: item.regulatoryDueAt }, occurredAt: now });
    }
  }
  const overdueComplianceCases = await InstitutionalComplianceCase.find({ status: { $in: ["submitted", "triage", "under_review", "more_information_required", "in_progress"] }, dueAt: { $lte: now } }).select("_id caseRef caseType reportedBy subjectUserId partnerId severity").lean();
  for (const item of overdueComplianceCases) {
    await InstitutionalComplianceCase.updateOne({ _id: item._id, status: { $in: ["submitted", "triage", "under_review", "more_information_required", "in_progress"] } }, { $set: { status: "overdue" } });
    await InstitutionalAuditEvent.create({ actorUserId: "system:institutional-expiry-worker", partnerId: item.partnerId, resourceType: "compliance_case", resourceId: String(item._id), action: "compliance_case.overdue", outcome: "recorded", metadata: { caseRef: item.caseRef, caseType: item.caseType }, occurredAt: now });
    const superAdmins: any[] = await User.find({ role: "super_admin" }).select("_id").lean();
    await enqueueNotification({ eventType: "institutional.compliance_case_overdue", source: "institutional-expiry-worker", recipients: superAdmins.map(u => String(u._id)), title: "Compliance case overdue", message: `A ${item.caseType.replaceAll("_", " ")} case has passed its internal review target and requires attention.`, severity: item.severity === "critical" ? "critical" : "warning", resourceId: String(item._id), resourceUrl: "/admin/institutions", idempotencyKey: `institutional-compliance-overdue:${String(item._id)}` });
  }
  const expiredRequests = await InstitutionalAccessRequest.find({ status: { $in: ["draft", "submitted", "authorization_review", "legal_review", "approved", "more_information_required"] }, expiresAt: { $lte: now } }).select("_id partnerId").lean();
  for (const item of expiredRequests) {
    await InstitutionalAccessRequest.updateOne({ _id: item._id, status: { $in: ["draft", "submitted", "authorization_review", "legal_review", "approved", "more_information_required"] } }, { $set: { status: "expired", decisionReason: "Request validity period elapsed" } });
    await InstitutionalAuditEvent.create({ actorUserId: "system:institutional-expiry-worker", partnerId: item.partnerId, resourceType: "access_request", resourceId: String(item._id), action: "access_request.expired", outcome: "recorded", occurredAt: now });
  }
  return { expiredInvitations: expiredInvitations.length, expiredPartners: expiredPartners.length, expiredAgreements: expiredAgreements.length, expiredGrants: expiredGrants.length, expiredAuthorizations: expiredAuthorizations.length, expiredLegalAuthorities: expiredLegal.length, overdueComplianceCases: overdueComplianceCases.length, regulatoryDueCases: regulatoryDueCases.length, expiredRequests: expiredRequests.length };
}

export function startNotificationWorker() {
  if (timer) return;
  timer = setInterval(() => { void runNotificationWorkerOnce(); }, 1000); timer.unref();
  escalationTimer = setInterval(() => { void runEscalationSweep().catch((e) => logger.error({ error: String(e) }, "Notification escalation sweep failed")); }, 30000); escalationTimer.unref();
  familyCheckInTimer = setInterval(() => {
    void runFamilyCheckInPromptSweep().catch((e) => logger.error({ error: String(e) }, "Family check-in prompt failed"));
    void runFamilyCheckInSweep().catch((e) => logger.error({ error: String(e) }, "Family check-in sweep failed"));
    void runFamilyCheckInEscalationSweep().catch((e) => logger.error({ error: String(e) }, "Family check-in escalation failed"));
    void runFamilyConsentExpirySweep().catch((e) => logger.error({ error: String(e) }, "Family consent expiry sweep failed"));
  }, 30000); familyCheckInTimer.unref();
  institutionalExpiryTimer = setInterval(() => { void runInstitutionalExpirySweep().catch((e) => logger.error({ error: String(e) }, "Institutional expiry sweep failed")); }, 5 * 60 * 1000); institutionalExpiryTimer.unref();
  pushReceiptTimer = setInterval(() => { void runPushReceiptSweep().catch((e) => logger.error({ error: String(e) }, "Expo push receipt sweep failed")); }, 5 * 60 * 1000); pushReceiptTimer.unref();
  logger.info("Durable MongoDB notification worker started");
}
export function stopNotificationWorker() { if (timer) clearInterval(timer); if (escalationTimer) clearInterval(escalationTimer); if (familyCheckInTimer) clearInterval(familyCheckInTimer); if (institutionalExpiryTimer) clearInterval(institutionalExpiryTimer); if(pushReceiptTimer)clearInterval(pushReceiptTimer); timer = undefined; escalationTimer = undefined; familyCheckInTimer = undefined; institutionalExpiryTimer = undefined; pushReceiptTimer=undefined; }
