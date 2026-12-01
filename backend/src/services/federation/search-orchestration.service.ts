import { createHash } from "node:crypto";
import { Types } from "mongoose";
import { FederationCapabilityGrant, FederationParticipant } from "../../models/federation/federationModels.js";
import { FederationSearch } from "../../models/federation/phase2Models.js";
import { FederationSearchDispatch } from "../../models/federation/phase3Models.js";
import type { AuthoritativeSearchDecision } from "./authoritative-search-authorization.service.js";

export interface SearchAuthorizationContext {
  requesterParticipantId: string;
  purpose: string;
  jurisdiction: string;
  authorizationRef: string;
  authorizationDecision: AuthoritativeSearchDecision;
  dataClass: string;
  resourceTypes: string[];
}

/** Fail-closed discovery. It plans eligible participants only; it does not dispatch until a certified transport is injected. */
export async function planFederatedSearch(searchId: string, context: SearchAuthorizationContext) {
  if (!Types.ObjectId.isValid(searchId) || !context.authorizationRef || !context.purpose || !context.jurisdiction) throw new Error("SEARCH_AUTHORIZATION_CONTEXT_REQUIRED");
  const decision = context.authorizationDecision;
  if (!decision?.allowed || decision.authorizationRef !== context.authorizationRef || decision.purpose !== context.purpose || decision.jurisdiction !== context.jurisdiction || decision.expiresAt <= new Date()) throw new Error("SEARCH_AUTHORITATIVE_AUTHORIZATION_NOT_VALID");
  const search: any = await FederationSearch.findOne({ _id: searchId, requesterParticipantId: context.requesterParticipantId, status: "pending_review", expiresAt: { $gt: new Date() } });
  if (!search) throw new Error("SEARCH_NOT_ELIGIBLE_FOR_PLANNING");
  if (search.purpose !== context.purpose || search.jurisdiction !== context.jurisdiction || search.authorizationRef !== context.authorizationRef) throw new Error("SEARCH_AUTHORIZATION_MISMATCH");
  if (decision.caseRef && String(decision.caseRef) !== String(search.recoveryCaseId || "")) throw new Error("SEARCH_CASE_ASSIGNMENT_MISMATCH");
  if (decision.subjectUserId !== String(search.ownerUserId || "")) throw new Error("SEARCH_AUTHORIZATION_SUBJECT_MISMATCH");
  const grants: any[] = await FederationCapabilityGrant.find({ capability: "detection.search.respond", purpose: context.purpose, jurisdiction: context.jurisdiction, status: "approved", effectiveAt: { $lte: new Date() }, $and: [{ $or: [{ expiresAt: null }, { expiresAt: { $gt: new Date() } }] }] }).lean();
  const eligible = [];
  for (const grant of grants) {
    if (grant.caseRequired && !decision.caseRef) continue;
    if (grant.consentRequired && decision.basis !== "subject_consent") continue;
    if (grant.dataClasses?.length && !grant.dataClasses.includes(context.dataClass)) continue;
    if (grant.allowedResourceTypes?.length && !context.resourceTypes.some(type => grant.allowedResourceTypes.includes(type))) continue;
    const participant: any = await FederationParticipant.findOne({ _id: grant.participantId, status: "approved", jurisdiction: context.jurisdiction, participantType: { $in: ["telecom", "insurance", "law_enforcement", "device_owner"] } }).select("_id participantType country jurisdiction").lean();
    if (participant) eligible.push({ participant, grant });
  }
  const scopeDigest = createHash("sha256").update(JSON.stringify({ purpose: context.purpose, jurisdiction: context.jurisdiction, dataClass: context.dataClass, resourceTypes: [...context.resourceTypes].sort() })).digest("hex");
  const created = [];
  for (const item of eligible) {
    const row = await FederationSearchDispatch.findOneAndUpdate({ searchId: search._id, participantId: item.participant._id }, { $setOnInsert: { searchId: search._id, participantId: item.participant._id, capabilityGrantId: item.grant._id, status: "planned", authorizationRef: context.authorizationRef, purpose: context.purpose, scopeDigest } }, { upsert: true, new: true });
    created.push({ dispatchId: String(row._id), participantId: String(item.participant._id), participantType: item.participant.participantType, status: row.status });
  }
  return { searchId: String(search._id), planned: created.length, dispatches: created, dispatched: false, reason: "A certified outbound transport and independent participant decision are required before dispatch." };
}
