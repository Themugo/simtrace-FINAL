import { Types } from "mongoose";
import { InstitutionalAuthorization, InstitutionalLegalAuthority } from "../../models/institutional.model.js";
import { LostDeviceReport } from "../../models/lostDeviceReport.model.js";

export type SearchBasis = "subject_consent" | "legal_process";
export interface AuthoritativeSearchRequest {
  authorizationRef: string;
  basis: SearchBasis;
  subjectUserId: string;
  requestingUserId: string;
  purpose: string;
  jurisdiction: string;
  scope: string;
  caseRef?: string;
  now?: Date;
}
export interface AuthoritativeSearchDecision {
  allowed: true;
  authorizationRef: string;
  basis: SearchBasis;
  subjectUserId: string;
  requestingUserId: string;
  purpose: string;
  jurisdiction: string;
  scope: string;
  caseRef?: string;
  expiresAt: Date;
  evidenceId: string;
}

/** Resolves persisted evidence. Request-body booleans and unverified reference strings are never accepted as proof. */
export async function verifyAuthoritativeSearchAuthorization(input: AuthoritativeSearchRequest): Promise<AuthoritativeSearchDecision> {
  const now = input.now || new Date();
  if (!input.authorizationRef || !input.subjectUserId || !input.requestingUserId || !input.purpose || !input.jurisdiction || !input.scope) throw new Error("SEARCH_AUTHORIZATION_CONTEXT_REQUIRED");
  if (input.basis === "subject_consent") {
    if (!Types.ObjectId.isValid(input.authorizationRef)) throw new Error("SEARCH_CONSENT_REFERENCE_INVALID");
    const consent: any = await InstitutionalAuthorization.findOne({
      _id: input.authorizationRef,
      subjectUserId: input.subjectUserId,
      status: "active",
      purpose: input.purpose,
      scopes: input.scope,
      grantedAt: { $lte: now },
      expiresAt: { $gt: now },
    }).select("_id subjectUserId purpose scopes expiresAt basis").lean();
    if (!consent || consent.basis !== "subject_consent") throw new Error("SEARCH_CONSENT_NOT_VERIFIED");
    return { allowed: true, authorizationRef: input.authorizationRef, basis: input.basis, subjectUserId: input.subjectUserId, requestingUserId: input.requestingUserId, purpose: input.purpose, jurisdiction: input.jurisdiction, scope: input.scope, caseRef: input.caseRef, expiresAt: consent.expiresAt, evidenceId: String(consent._id) };
  }
  if (!Types.ObjectId.isValid(input.authorizationRef)) throw new Error("SEARCH_LEGAL_AUTHORITY_REFERENCE_INVALID");
  const authority: any = await InstitutionalLegalAuthority.findOne({
    _id: input.authorizationRef,
    targetUserId: input.subjectUserId,
    jurisdiction: input.jurisdiction,
    verificationStatus: "verified",
    authorizedScopes: input.scope,
    issuedAt: { $lte: now },
    $or: [{ expiresAt: null }, { expiresAt: { $gt: now } }],
  }).select("_id targetUserId jurisdiction authorizedScopes expiresAt verificationStatus").lean();
  if (!authority) throw new Error("SEARCH_LEGAL_AUTHORITY_NOT_VERIFIED");
  if (!input.caseRef || !Types.ObjectId.isValid(input.caseRef) || !Types.ObjectId.isValid(input.requestingUserId)) throw new Error("SEARCH_CASE_ASSIGNMENT_REQUIRED");
  const assignedCase: any = await LostDeviceReport.findOne({
    _id: input.caseRef,
    verifiedOwnerId: input.subjectUserId,
    assignedReviewerId: input.requestingUserId,
    active: true,
    status: { $in: ["ACTIVE", "UNDER_REVIEW", "ESCALATED"] },
  }).select("_id verifiedOwnerId assignedReviewerId status").lean();
  if (!assignedCase) throw new Error("SEARCH_CASE_ASSIGNMENT_NOT_VERIFIED");
  return { allowed: true, authorizationRef: input.authorizationRef, basis: input.basis, subjectUserId: input.subjectUserId, requestingUserId: input.requestingUserId, purpose: input.purpose, jurisdiction: input.jurisdiction, scope: input.scope, caseRef: input.caseRef, expiresAt: authority.expiresAt || new Date(now.getTime() + 5 * 60_000), evidenceId: String(authority._id) };
}
