import { FederationCapabilityGrant, FederationParticipant } from "../../models/federation/federationModels.js";

export interface FederationAuthorizationRequest {
  participantId: string;
  capability: string;
  purpose: string;
  jurisdiction: string;
  authorizationRef: string;
  caseRef?: string;
  consentRef?: string;
  resourceType?: string;
  now?: Date;
}

export type FederationAuthorizationDecision =
  | { allowed: true; participantId: string; grantId: string; capability: string; purpose: string; authorizationRef: string }
  | { allowed: false; code: string; reason: string };

/** Fail-closed policy gate. Authentication alone never grants access to participant data. */
export async function authorizeFederationOperation(
  request: FederationAuthorizationRequest,
): Promise<FederationAuthorizationDecision> {
  const now = request.now || new Date();
  if (!request.authorizationRef || !request.purpose || !request.jurisdiction) {
    return { allowed: false, code: "AUTHORIZATION_CONTEXT_REQUIRED", reason: "A purpose, jurisdiction and authorization reference are required." };
  }
  const participant = await FederationParticipant.findById(request.participantId).lean();
  if (!participant || participant.status !== "approved") {
    return { allowed: false, code: "PARTICIPANT_NOT_APPROVED", reason: "The participant is not approved for federation operations." };
  }
  if (participant.jurisdiction !== request.jurisdiction) {
    return { allowed: false, code: "JURISDICTION_MISMATCH", reason: "The request jurisdiction does not match the participant authorization boundary." };
  }
  const grant = await FederationCapabilityGrant.findOne({
    participantId: participant._id,
    capability: request.capability,
    purpose: request.purpose,
    jurisdiction: request.jurisdiction,
    status: "approved",
    effectiveAt: { $lte: now },
    $or: [{ expiresAt: null }, { expiresAt: { $gt: now } }],
  }).lean();
  if (!grant) return { allowed: false, code: "CAPABILITY_NOT_GRANTED", reason: "No active participant grant covers this capability and purpose." };
  if (grant.caseRequired && !request.caseRef) {
    return { allowed: false, code: "CASE_REFERENCE_REQUIRED", reason: "This capability requires an assigned case reference." };
  }
  if (grant.consentRequired && !request.consentRef) {
    return { allowed: false, code: "CONSENT_REFERENCE_REQUIRED", reason: "This capability requires a valid consent reference." };
  }
  if (request.resourceType && grant.allowedResourceTypes?.length && !grant.allowedResourceTypes.includes(request.resourceType)) {
    return { allowed: false, code: "RESOURCE_TYPE_NOT_GRANTED", reason: "The resource type is outside the participant capability grant." };
  }
  return {
    allowed: true,
    participantId: String(participant._id),
    grantId: String(grant._id),
    capability: request.capability,
    purpose: request.purpose,
    authorizationRef: request.authorizationRef,
  };
}

export function assertDetectionResourceOwner(input: {
  participantType: string;
  participantOwnerUserId?: string;
  participantOrganizationId?: string;
  resourceOwnerUserId?: string;
  resourceOrganizationId?: string;
}): { valid: true } | { valid: false; code: string } {
  const deviceOwner = input.participantType === "device_owner";
  if (deviceOwner) {
    return input.participantOwnerUserId && input.resourceOwnerUserId === input.participantOwnerUserId && !input.resourceOrganizationId
      ? { valid: true }
      : { valid: false, code: "RESOURCE_OWNER_MISMATCH" };
  }
  return input.participantOrganizationId && input.resourceOrganizationId === input.participantOrganizationId && !input.resourceOwnerUserId
    ? { valid: true }
    : { valid: false, code: "RESOURCE_OWNER_MISMATCH" };
}
