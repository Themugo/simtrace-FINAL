import crypto from "crypto";
import mongoose from "mongoose";
import { EntityModel } from "../../models/entity.model.js";
import { IntelligenceEventModel } from "../../models/intelligenceEvent.model.js";
import { IntelligenceAlertModel } from "../../models/intelligenceAlert.model.js";
import { Device } from "../../models/device.model.js";
import { DeviceEvidence } from "../../models/deviceEvidence.model.js";
import { LocationConsent, LocationRecord } from "../../models/location.model.js";
import { FamilyMembership, FamilyConsent, FamilyCheckIn, SafeguardingReport } from "../../models/familySafety.model.js";
import { InstitutionalPartner, InstitutionalMember, InstitutionalAccessRequest, InstitutionalAgreement, InstitutionalScopeGrant } from "../../models/institutional.model.js";
import { AuditLog } from "../../models/auditLog.model.js";
import { AIExecutionModel, type IAIExecution, type AICapability, type AIRisk, type AIObservation, type AIValidationState } from "../../models/aiExecution.model.js";
import { AIExecutionReviewModel, type IAIExecutionReview, type AIExecutionReviewDecision } from "../../models/aiExecutionReview.model.js";
import { AIProviderRegistry } from "../providers/providerRegistry.js";
import { AppError } from "../../utils/AppError.js";
import { hasSecurityPermission, normalizeRole } from "../../security/policy.js";
import { validateIntelligenceAccess } from "../../security/intelligence-policy.js";
import { validateAIOutput } from "./aiOutputValidation.service.js";

export interface AIActor { id: string; role: string; organizationId?: string; }
export interface CreateAIAnalysisInput { capability: AICapability; sourceId: string; purpose: string; idempotencyKey?: string; partnerId?: string; access?: { sensitivity?: string; authorization?: string; consent?: string }; }

const CAPABILITY_CATALOG: Array<{ id: AICapability; label: string; risk: AIRisk; source: string; enabled: boolean; description: string }> = [
  { id: "incident_summary", label: "Incident summary", risk: "high", source: "organization intelligence entity and event history", enabled: true, description: "Summarises an organisation-scoped entity timeline and highlights source-backed gaps." },
  { id: "device_event_analysis", label: "Device and event analysis", risk: "medium", source: "organization intelligence entity and event history", enabled: true, description: "Summarises event frequency, recorded event types and source status without inferring missing telecom data." },
  { id: "location_summary", label: "Consent-scoped location summary", risk: "high", source: "consented location session metadata", enabled: true, description: "Summarises capture timestamps and reported accuracy only; does not decrypt or infer coordinates." },
  { id: "evidence_summary", label: "Evidence metadata summary", risk: "medium", source: "owner-accessible available evidence metadata", enabled: true, description: "Summarises evidence metadata and scan/integrity states; does not inspect or alter original files." },
  { id: "family_safety_summary", label: "Family safety summary", risk: "medium", source: "active guardian-authorised family records", enabled: true, description: "Summarises permitted check-in and safeguarding statuses without profiling family members." },
  { id: "institutional_request_summary", label: "Institutional request review aid", risk: "high", source: "verified institutional membership and access request", enabled: true, description: "Compares a request scope with active agreement-backed grants; never approves or executes access." },
  { id: "operational_summary", label: "Operational summary", risk: "low", source: "organisation-scoped intelligence alerts", enabled: true, description: "Aggregates operational counts from recorded alerts without generating individual risk conclusions." },
];

function assertText(value: unknown, name: string, max = 160): string {
  if (typeof value !== "string" || !value.trim() || value.trim().length > max) throw AppError.badRequest(`${name} is required and must be at most ${max} characters`);
  return value.trim();
}
function assertObjectId(value: string, name: string): string {
  if (!mongoose.isValidObjectId(value)) throw AppError.badRequest(`${name} must be a valid record identifier`);
  return value;
}
function ref(type: string, id: unknown, label?: string) { return { type, id: String(id), ...(label ? { label } : {}) }; }
function observation(kind: AIObservation["kind"], text: string, sourceRefs: string[], truthState: AIObservation["truthState"]): AIObservation { return { kind, text, sourceRefs, truthState }; }
function riskFor(capability: AICapability): AIRisk { return CAPABILITY_CATALOG.find((x) => x.id === capability)?.risk ?? "high"; }
function requireOrgIntelligence(actor: AIActor, purpose: string, access?: CreateAIAnalysisInput["access"]): string {
  const orgId = actor.organizationId;
  if (!orgId) throw AppError.forbidden("An authenticated organisation context is required for institutional intelligence analysis");
  if (!hasSecurityPermission(actor.role, "VIEW_INTELLIGENCE")) throw AppError.forbidden("VIEW_INTELLIGENCE permission is required");
  const allowedPurposes = new Set(["operations", "security", "recovery", "investigation", "fraud", "compliance"]);
  if (!allowedPurposes.has(purpose)) throw AppError.badRequest("A permitted intelligence purpose must be declared");
  const decision = validateIntelligenceAccess({ role: actor.role, purpose, sensitivity: access?.sensitivity || "STANDARD", authorization: access?.authorization, consent: access?.consent });
  if (!decision.allowed) throw AppError.forbidden(decision.reason || "Intelligence access policy denied this request");
  return orgId;
}

export class AIIntelligenceService {
  static catalog() { return CAPABILITY_CATALOG.map((item) => ({ ...item, provider: "SIMTRACE_RULE_ENGINE", externalProviderProcessing: false, humanReviewRequired: item.risk !== "low" })); }

  static governance(actor: AIActor) {
    if (!hasSecurityPermission(actor.role, "MANAGE_INTELLIGENCE")) throw AppError.forbidden("MANAGE_INTELLIGENCE permission is required");
    return {
      provider: AIProviderRegistry.status(),
      capabilities: this.catalog(),
      policies: {
        externalProcessingDefault: "disabled",
        highRiskHumanReview: "mandatory for organisation-scoped outputs",
        mediumRiskHumanReview: "mandatory for organisation-scoped outputs",
        lowRiskHumanReview: "not required for non-consequential summaries",
        requesterMayReviewOwnOutput: false,
        originalEvidenceMayBeModified: false,
        autonomousEnforcement: false,
      },
    };
  }

  static async overview(actor: AIActor) {
    if (actor.organizationId && !hasSecurityPermission(actor.role, "VIEW_INTELLIGENCE")) throw AppError.forbidden("VIEW_INTELLIGENCE permission is required");
    const filter = actor.organizationId ? { organizationId: actor.organizationId } : { requesterId: actor.id };
    const [total, validated, pendingReview, rejected, failed, recent] = await Promise.all([
      AIExecutionModel.countDocuments(filter),
      AIExecutionModel.countDocuments({ ...filter, validationState: { $in: ["validated", "validated_with_warnings"] } }),
      AIExecutionModel.countDocuments({ ...filter, reviewState: "pending" }),
      AIExecutionModel.countDocuments({ ...filter, validationState: "rejected" }),
      AIExecutionModel.countDocuments({ ...filter, status: "failed" }),
      AIExecutionModel.find(filter).sort({ createdAt: -1 }).limit(12).lean(),
    ]);
    return { metrics: { total, validated, pendingReview, rejected, failed }, recent };
  }

  static async create(actor: AIActor, input: CreateAIAnalysisInput) {
    const capability = input.capability;
    if (!CAPABILITY_CATALOG.some((item) => item.id === capability && item.enabled)) throw AppError.badRequest("Unsupported or disabled AI capability");
    const sourceId = capability === "operational_summary" && actor.organizationId
      ? actor.organizationId
      : assertText(input.sourceId, "sourceId");
    const purpose = assertText(input.purpose, "purpose", 80);
    const idempotencyKey = input.idempotencyKey?.trim();
    if (idempotencyKey && idempotencyKey.length > 128) throw AppError.badRequest("Idempotency key must not exceed 128 characters");
    const orgScoped = ["incident_summary", "device_event_analysis", "institutional_request_summary", "operational_summary"].includes(capability);
    const organizationId = orgScoped ? requireOrgIntelligence(actor, purpose, input.access) : undefined;
    if (idempotencyKey) {
      const existing = await AIExecutionModel.findOne({ requesterId: actor.id, ...(organizationId ? { organizationId } : {}), idempotencyKey });
      if (existing) return existing;
    }

    const sourceReferences: Array<{ type: string; id: string; label?: string; version?: string }> = [];
    const observations: AIObservation[] = [];
    const limitations: string[] = ["This result is generated by deterministic SIMTRACE rules, not an external generative AI model.", "An observation is not proof of a person's identity, conduct, physical presence or wrongdoing.", "No autonomous enforcement, tracking, disclosure or access decision is performed.", "This release does not resolve contradictions across records outside the retrieved source set or establish that all relevant records were available.", "The execution stores source identifiers and bounded observations, not a full raw-data snapshot; replay depends on source record retention and version availability."];
    let summary = "";
    let sourceType = "unknown";

    if (capability === "incident_summary" || capability === "device_event_analysis") {
      assertObjectId(sourceId, "sourceId");
      const entity = await EntityModel.findOne({ _id: sourceId, organizationId }).lean();
      if (!entity) throw AppError.notFound("The source entity was not found within the authenticated organisation");
      const events = await IntelligenceEventModel.find({ entityId: String(entity._id) }).sort({ timestamp: -1 }).limit(200).lean();
      const entityRef = String(entity._id);
      sourceReferences.push(ref("intelligence_entity", entityRef, "Organisation intelligence entity"));
      observations.push(observation("source_fact", `A source entity of type ${entity.entityType} with status ${entity.status} is recorded in this organisation.`, [entityRef], "OBSERVED"));
      if (events.length) {
        const eventIds = events.map((event) => String(event._id));
        sourceReferences.push(...events.map((event) => ref("intelligence_event", event._id, event.eventType)));
        const eventTypes = [...new Set(events.map((event) => event.eventType))].slice(0, 12);
        const latest = events[0]?.timestamp ? new Date(events[0].timestamp).toISOString() : "unavailable";
        observations.push(observation("source_fact", `${events.length} recorded event(s) were found; event types include ${eventTypes.join(", ") || "unclassified"}. Latest recorded event: ${latest}.`, eventIds, "OBSERVED"));
        const warnings = events.filter((event) => event.severity === "warning" || event.severity === "error" || event.severity === "critical");
        if (warnings.length) observations.push(observation("derived_observation", `${warnings.length} of the retrieved events carry warning, error or critical source severity labels. This is a source classification, not a finding of misconduct.`, warnings.map((event) => String(event._id)), "DERIVED"));
        else observations.push(observation("derived_observation", "No retrieved event carries a warning, error or critical source severity label.", eventIds, "DERIVED"));
      } else {
        observations.push(observation("missing_information", "No event history was found for this entity in the queried source collection. This does not establish that no activity occurred.", [entityRef], "UNKNOWN"));
        limitations.push("No events were available; the analysis cannot assess event patterns or chronology.");
      }
      summary = capability === "incident_summary" ? `Incident context summary for the organisation-scoped ${entity.entityType.toLowerCase()} record. ${events.length} event record(s) were available for review.` : `Device/event activity summary for the organisation-scoped ${entity.entityType.toLowerCase()} record. ${events.length} event record(s) were available for review.`;
      sourceType = "organization_intelligence_entity";
    } else if (capability === "location_summary") {
      assertObjectId(sourceId, "sourceId");
      const device = await Device.findOne({ _id: sourceId }).select("_id deviceName category status").lean();
      if (!device) throw AppError.notFound("The device was not found");
      const consent = await LocationConsent.findOne({ deviceId: device._id, recipientId: actor.id, status: "GRANTED", scopes: "history", expiresAt: { $gt: new Date() } }).lean();
      if (!consent) throw AppError.forbidden("An active, unexpired location-history consent is required for this analysis");
      const records = await LocationRecord.find({ deviceId: device._id, ownerId: consent.ownerId, consentId: consent._id }).select("capturedAt receivedAt accuracyM source quality integrityStatus").sort({ capturedAt: -1 }).limit(500).lean();
      const deviceRef = String(device._id);
      sourceReferences.push(ref("owned_device", deviceRef, "User-owned device"), ref("location_consent", consent._id, "Active location-history consent"));
      observations.push(observation("source_fact", `An active location-history consent record was verified for this device; ${records.length} location metadata record(s) were retrieved. Coordinates were not decrypted or included.`, [deviceRef, String(consent._id)], "OBSERVED"));
      if (records.length) {
        const ids = records.map((r: any) => String(r._id));
        sourceReferences.push(...records.map((r: any) => ref("location_metadata", r._id, "Location capture metadata")));
        const oldest = records[records.length - 1]?.capturedAt ? new Date(records[records.length - 1].capturedAt).toISOString() : "unknown";
        const newest = records[0]?.capturedAt ? new Date(records[0].capturedAt).toISOString() : "unknown";
        const avgAccuracy = Math.round(records.reduce((sum: number, r: any) => sum + Number(r.accuracyM || 0), 0) / records.length);
        observations.push(observation("source_fact", `Recorded capture window: ${oldest} to ${newest}. Mean reported accuracy: ${avgAccuracy} metres. These metadata do not prove a person's presence at any location.`, ids, "OBSERVED"));
        const weak = records.filter((r: any) => ["LOW_CONFIDENCE", "STALE", "UNVERIFIED"].includes(r.quality) || r.integrityStatus !== "VALIDATED");
        if (weak.length) observations.push(observation("derived_observation", `${weak.length} location record(s) have low-confidence, stale, unverified or not-validated quality flags and should be treated cautiously.`, weak.map((r: any) => String(r._id)), "DERIVED"));
      } else observations.push(observation("missing_information", "No location metadata records were found within the active consent scope.", [String(consent._id)], "UNKNOWN"));
      summary = `Consent-scoped location metadata summary. ${records.length} record(s) were available; coordinate values were not accessed.`;
      sourceType = "consented_location_metadata";
      limitations.push("This analysis deliberately does not decrypt coordinates or infer routes, destinations or physical presence.");
    } else if (capability === "evidence_summary") {
      assertObjectId(sourceId, "sourceId");
      const device = await Device.findOne({ _id: sourceId, owner: actor.id }).select("_id deviceName category").lean();
      if (!device) throw AppError.notFound("The device was not found among devices owned by the authenticated user");
      const evidence = await DeviceEvidence.find({ deviceId: device._id, submittedBy: actor.id, status: "available" }).select("_id evidenceType sha256 sizeBytes malwareScanStatus sourceMethod receivedAt legalHold").sort({ receivedAt: -1 }).limit(100).lean();
      const deviceRef = String(device._id);
      sourceReferences.push(ref("owned_device", deviceRef, "User-owned device"));
      if (evidence.length) {
        sourceReferences.push(...evidence.map((item: any) => ref("device_evidence", item._id, item.evidenceType)));
        const clean = evidence.filter((item: any) => item.malwareScanStatus === "clean").length;
        const pending = evidence.filter((item: any) => ["pending", "not_configured"].includes(item.malwareScanStatus)).length;
        observations.push(observation("source_fact", `${evidence.length} available evidence metadata record(s) were found. ${clean} have a recorded clean malware scan; ${pending} have pending or unconfigured scan status.`, evidence.map((item: any) => String(item._id)), "OBSERVED"));
        observations.push(observation("source_fact", "Evidence hashes are referenced as stored metadata only; this analysis did not read, alter or authenticate original evidence content.", evidence.map((item: any) => String(item._id)), "OBSERVED"));
      } else observations.push(observation("missing_information", "No available evidence metadata submitted by the authenticated device owner was found.", [deviceRef], "UNKNOWN"));
      summary = `Evidence metadata summary for an owner-accessible device. ${evidence.length} available evidence record(s) were considered; original files were not opened.`;
      sourceType = "owner_accessible_evidence_metadata";
      limitations.push("Metadata review cannot establish authenticity, completeness or absence of manipulation in original evidence.");
    } else if (capability === "family_safety_summary") {
      assertObjectId(sourceId, "sourceId");
      const membership = await FamilyMembership.findOne({ familyId: sourceId, userId: actor.id, status: "active", role: { $in: ["owner", "guardian"] }, permissions: { $in: ["receive_safety_alerts", "manage_dependent_safety"] } }).lean();
      if (!membership) throw AppError.forbidden("An active owner/guardian membership with family safety permission is required");
      if (membership.role === "guardian") {
        if (!membership.consentId) throw AppError.forbidden("Guardian safety analysis requires a linked, active family consent record");
        const consent = await FamilyConsent.findOne({ _id: membership.consentId, familyId: sourceId, grantedToUserId: actor.id, status: "active", $or: [{ expiresAt: null }, { expiresAt: { $gt: new Date() } }] }).lean();
        if (!consent) throw AppError.forbidden("Guardian family consent is missing, expired or revoked");
      }
      const [checkIns, reports] = await Promise.all([
        FamilyCheckIn.find({ familyId: sourceId }).select("_id status expectedAt createdAt").sort({ createdAt: -1 }).limit(100).lean(),
        SafeguardingReport.find({ familyId: sourceId }).select("_id category status createdAt").sort({ createdAt: -1 }).limit(100).lean(),
      ]);
      const familyRef = String(sourceId);
      sourceReferences.push(ref("family", familyRef, "Authorised family context"));
      if (checkIns.length) {
        sourceReferences.push(...checkIns.map((x: any) => ref("family_check_in", x._id, "Family check-in status")));
        const missed = checkIns.filter((x: any) => x.status === "missed").length;
        observations.push(observation("source_fact", `${checkIns.length} family check-in record(s) were found; ${missed} are currently marked missed. This is a workflow status, not a conclusion about a dependent's behaviour or safety.`, checkIns.map((x: any) => String(x._id)), "OBSERVED"));
      } else observations.push(observation("missing_information", "No family check-in records were found in this family context.", [familyRef], "UNKNOWN"));
      if (reports.length) {
        sourceReferences.push(...reports.map((x: any) => ref("safeguarding_report", x._id, "Safeguarding report status")));
        observations.push(observation("source_fact", `${reports.length} safeguarding report status record(s) are present. Report descriptions and personal narratives were not supplied to the analysis.`, reports.map((x: any) => String(x._id)), "OBSERVED"));
      }
      summary = `Guardian-authorised family safety workflow summary. ${checkIns.length} check-in and ${reports.length} safeguarding status record(s) were considered.`;
      sourceType = "guardian_authorised_family_workflow";
      limitations.push("No behavioural profiling, accusations, covert monitoring or punitive recommendation is produced.");
    } else if (capability === "institutional_request_summary") {
      const partnerId = assertObjectId(assertText(input.partnerId, "partnerId"), "partnerId");
      assertObjectId(sourceId, "sourceId");
      const [partner, member] = await Promise.all([
        InstitutionalPartner.findOne({ _id: partnerId, status: "active", verificationStatus: "verified" }).lean(),
        InstitutionalMember.findOne({ partnerId, userId: actor.id, status: "active", role: { $in: ["owner", "institution_admin", "request_officer", "compliance_officer", "viewer"] } }).lean(),
      ]);
      if (!partner || !member) throw AppError.forbidden("Verified active institutional membership is required");
      const request = await InstitutionalAccessRequest.findOne({ _id: sourceId, partnerId }).lean();
      if (!request) throw AppError.notFound("The access request was not found within this institution");
      const grants = await InstitutionalScopeGrant.find({ partnerId, scope: request.scope, status: "active", validFrom: { $lte: new Date() }, $or: [{ validUntil: null }, { validUntil: { $gt: new Date() } }] }).lean();
      const grantIds = grants.map((x: any) => x.agreementId);
      const agreements = grantIds.length ? await InstitutionalAgreement.find({ _id: { $in: grantIds }, partnerId, status: "active", effectiveAt: { $lte: new Date() }, $or: [{ expiresAt: null }, { expiresAt: { $gt: new Date() } }] }).lean() : [];
      const backed = grants.some((grant: any) => agreements.some((agreement: any) => String(agreement._id) === String(grant.agreementId) && (!agreement.permittedPurposes?.length || agreement.permittedPurposes.includes(request.purpose))));
      sourceReferences.push(ref("institutional_partner", partnerId, "Verified institution"), ref("institutional_access_request", sourceId, "Institutional access request"));
      if (grants.length) sourceReferences.push(...grants.map((x: any) => ref("institutional_scope_grant", x._id, "Scope grant")));
      if (agreements.length) sourceReferences.push(...agreements.map((x: any) => ref("institutional_agreement", x._id, "Active agreement")));
      observations.push(observation("source_fact", `Request status is ${request.status}; requested scope is ${request.scope}; declared purpose is ${request.purpose}; urgency is ${request.urgency}. Subject identifiers and supporting evidence content are excluded from this summary.`, [String(sourceId)], "OBSERVED"));
      observations.push(observation("derived_observation", backed ? "An active scope grant and active agreement were found for this requested scope and declared purpose. This is not an access approval." : "No matching active agreement-backed scope grant was verified for this request and purpose. The request must not be treated as authorised on this analysis alone.", sourceReferences.filter((x) => x.type === "institutional_scope_grant" || x.type === "institutional_agreement" || x.type === "institutional_access_request").map((x) => x.id), "DERIVED"));
      summary = `Institutional request review aid for ${partner.displayName || partner.legalName}. Agreement-backed scope match: ${backed ? "found" : "not verified"}. No access was approved or executed.`;
      sourceType = "verified_institutional_request";
      limitations.push("This output does not approve legal authority, execute an agreement, grant a scope or authorise disclosure.");
    } else if (capability === "operational_summary") {
      const orgId = organizationId!;
      const alerts = await IntelligenceAlertModel.find({ organizationId: orgId }).select("_id status priority createdAt").sort({ createdAt: -1 }).limit(500).lean();
      sourceReferences.push(ref("organization", orgId, "Authenticated organisation"));
      if (alerts.length) {
        sourceReferences.push(...alerts.map((x: any) => ref("intelligence_alert", x._id, "Recorded alert")));
        const open = alerts.filter((x: any) => ["NEW", "UNDER_REVIEW"].includes(x.status)).length;
        const resolved = alerts.filter((x: any) => ["CONFIRMED", "DISMISSED"].includes(x.status)).length;
        observations.push(observation("source_fact", `${alerts.length} organisation-scoped alert record(s) were retrieved: ${open} open/under review and ${resolved} confirmed/dismissed.`, alerts.map((x: any) => String(x._id)), "OBSERVED"));
      } else observations.push(observation("missing_information", "No organisation-scoped intelligence alerts were found.", [orgId], "UNKNOWN"));
      summary = `Operational count summary for the authenticated organisation. ${alerts.length} alert record(s) were considered.`;
      sourceType = "organization_alert_aggregate";
    }

    const risk = riskFor(capability);
    const validation = validateAIOutput(observations, sourceReferences);
    const requiresIndependentReview = risk !== "low" && Boolean(organizationId);
    const reviewState = ["rejected", "insufficient_evidence"].includes(validation.state) ? "not_required" : requiresIndependentReview ? "pending" : "not_required";
    const validationState: AIValidationState = validation.state === "validated" && reviewState === "pending" ? "requires_human_review" : validation.state;
    let record: IAIExecution;
    try {
      record = await AIExecutionModel.create({
      organizationId, requesterId: actor.id, capability, purpose, sourceType, sourceId, sourceReferences,
      provider: "SIMTRACE_RULE_ENGINE", modelName: "simtrace-explainable-rules", promptVersion: "ruleset-1.0.0",
      risk, status: "completed", validationState, validationMessages: validation.messages, reviewState,
      summary, observations, confidence: { kind: "not_applicable", label: "No calibrated probability is produced by this deterministic ruleset." },
      limitations, idempotencyKey,
      });
    } catch (error: any) {
      if (error?.code === 11000 && idempotencyKey) {
        const duplicate = await AIExecutionModel.findOne({ requesterId: actor.id, ...(organizationId ? { organizationId } : {}), idempotencyKey });
        if (duplicate) return duplicate;
      }
      throw error;
    }
    await AuditLog.create({ userId: actor.id, action: "AI_ANALYSIS_CREATED", resource: "AIExecution", resourceId: String(record._id), metadata: { capability, organizationId: organizationId || null, risk, validationState, reviewState, sourceType } });
    return record;
  }

  static async list(actor: AIActor) {
    if (actor.organizationId && !hasSecurityPermission(actor.role, "VIEW_INTELLIGENCE")) throw AppError.forbidden("VIEW_INTELLIGENCE permission is required");
    const filter = actor.organizationId ? { organizationId: actor.organizationId } : { requesterId: actor.id };
    return AIExecutionModel.find(filter).sort({ createdAt: -1 }).limit(50).lean();
  }

  static async reviewQueue(actor: AIActor) {
    if (!actor.organizationId || !hasSecurityPermission(actor.role, "MANAGE_INTELLIGENCE")) throw AppError.forbidden("An organisation context and MANAGE_INTELLIGENCE permission are required");
    return AIExecutionModel.find({ organizationId: actor.organizationId, reviewState: "pending" }).sort({ createdAt: 1 }).limit(100).lean();
  }

  static async get(actor: AIActor, executionId: string) {
    assertObjectId(executionId, "executionId");
    if (actor.organizationId && !hasSecurityPermission(actor.role, "VIEW_INTELLIGENCE")) throw AppError.forbidden("VIEW_INTELLIGENCE permission is required");
    const filter = actor.organizationId ? { organizationId: actor.organizationId } : { requesterId: actor.id };
    const record = await AIExecutionModel.findOne({ _id: executionId, ...filter }).lean();
    if (!record) throw AppError.notFound("AI execution was not found in the authorised scope");
    return record;
  }

  static async reviewHistory(actor: AIActor, executionId: string) {
    const execution = await this.get(actor, executionId);
    return AIExecutionReviewModel.find({ executionId: String((execution as any)._id), ...(actor.organizationId ? { organizationId: actor.organizationId } : {}) }).sort({ createdAt: -1 }).lean();
  }

  static async review(actor: AIActor, executionId: string, decision: AIExecutionReviewDecision, notes: string) {
    if (!hasSecurityPermission(actor.role, "MANAGE_INTELLIGENCE")) throw AppError.forbidden("MANAGE_INTELLIGENCE permission is required to review AI outputs");
    if (!(["accept", "reject", "request_more_information", "escalate"] as string[]).includes(decision)) throw AppError.badRequest("Invalid human review decision");
    const cleanNotes = assertText(notes, "review notes", 3000);
    assertObjectId(executionId, "executionId");
    if (!actor.organizationId) throw AppError.forbidden("An organisation context is required for human review");
    const record = await AIExecutionModel.findOne({ _id: executionId, organizationId: actor.organizationId }).lean();
    if (!record) throw AppError.notFound("AI execution was not found in the reviewer's organisation");
    if (record.reviewState !== "pending") throw AppError.badRequest("This AI output is not awaiting human review");
    if (record.requesterId === actor.id) throw AppError.forbidden("Maker-checker control: the requester cannot review their own AI output");
    const outputHash = crypto.createHash("sha256").update(JSON.stringify({ summary: record.summary, observations: record.observations, sourceReferences: record.sourceReferences })).digest("hex");
    const nextReviewState = decision === "accept" ? "accepted" : decision === "reject" ? "rejected" : decision === "escalate" ? "escalated" : "more_information_required";
    const claimed = await AIExecutionModel.findOneAndUpdate(
      { _id: executionId, organizationId: actor.organizationId, reviewState: "pending" },
      { $set: { reviewState: nextReviewState, disposition: decision } },
      { new: true },
    );
    if (!claimed) throw AppError.badRequest("This AI output has already been reviewed by another authorised reviewer");
    let review: IAIExecutionReview;
    try {
      review = await AIExecutionReviewModel.create({ executionId: String(record._id), organizationId: record.organizationId, reviewerId: actor.id, requesterId: record.requesterId, decision, notes: cleanNotes, originalOutputHash: outputHash });
    } catch (error) {
      await AIExecutionModel.updateOne({ _id: executionId, organizationId: actor.organizationId, reviewState: nextReviewState, disposition: decision }, { $set: { reviewState: "pending" }, $unset: { disposition: 1 } });
      throw error;
    }
    await AuditLog.create({ userId: actor.id, action: "AI_HUMAN_REVIEW_RECORDED", resource: "AIExecution", resourceId: String(record._id), metadata: { decision, reviewId: String(review._id), originalOutputHash: outputHash } });
    return { execution: claimed, review };
  }

  static canViewIntelligence(actor: AIActor) { return hasSecurityPermission(actor.role, "VIEW_INTELLIGENCE"); }
  static canManageIntelligence(actor: AIActor) { return hasSecurityPermission(actor.role, "MANAGE_INTELLIGENCE"); }
  static normalisedRole(actor: AIActor) { return normalizeRole(actor.role); }
}
