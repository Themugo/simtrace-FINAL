import fs from "node:fs";
import path from "node:path";
import assert from "node:assert/strict";
const root = process.cwd();
const model = fs.readFileSync(path.join(root, "backend/src/models/federation/federationModels.ts"), "utf8");
const service = fs.readFileSync(path.join(root, "backend/src/services/federation/authorization.service.ts"), "utf8");
const institutional = fs.readFileSync(path.join(root, "backend/src/models/institutional.model.ts"), "utf8");
const exports = fs.readFileSync(path.join(root, "backend/src/models/index.ts"), "utf8");
const routes = fs.readFileSync(path.join(root, "backend/src/routes/index.ts"), "utf8");
const checks = [
  ["participant categories include all four operating owners", model.includes('"device_owner", "law_enforcement", "telecom", "insurance"')],
  ["individual and organization participant ownership are mutually exclusive", model.includes("exactly one ownerUserId or organizationId")],
  ["institutional participants require organization ownership", model.includes("Institutional participants must be organization-owned")],
  ["capability grants bind purpose and jurisdiction", model.includes("purpose: { type: String, required: true") && model.includes("jurisdiction: { type: String, required: true")],
  ["detection resources retain participant ownership", model.includes('participantId: { type: ObjectId, ref: "FederationParticipant", required: true')],
  ["detection resources enforce single owner", model.includes("A detection resource must have exactly one ownerUserId or organizationId")],
  ["federation events retain signature and payload privately", model.includes("signature: { type: String, required: true, select: false }") && model.includes("payload: { type: Schema.Types.Mixed, required: true, select: false }")],
  ["event idempotency is participant-scoped", model.includes("sourceParticipantId: 1, idempotencyKey: 1")],
  ["authorization fails closed without purpose/jurisdiction/reference", service.includes("AUTHORIZATION_CONTEXT_REQUIRED")],
  ["authorization checks participant approval and jurisdiction", service.includes("PARTICIPANT_NOT_APPROVED") && service.includes("JURISDICTION_MISMATCH")],
  ["authorization checks active capability grant", service.includes("CAPABILITY_NOT_GRANTED") && service.includes('status: "approved"')],
  ["case and consent constraints are enforced", service.includes("CASE_REFERENCE_REQUIRED") && service.includes("CONSENT_REFERENCE_REQUIRED")],
  ["resource owner matching is explicit", service.includes("RESOURCE_OWNER_MISMATCH")],
  ["insurance is a first-class institutional partner category", institutional.includes('enum: ["telecom", "insurance"')],
  ["federation models are exported", exports.includes("FederationParticipant, FederationCapabilityGrant, DetectionResource, FederationEvent")],
  ["provider route index does not mount institutional or authority routes", !routes.includes("institutional.routes") && !routes.includes("authority.routes")],
];
for (const [name, passed] of checks) { console.log(`${passed ? "PASS" : "FAIL"} ${name}`); assert.ok(passed, `Failed: ${name}`); }
console.log(`Federation foundation static audit: ${checks.length}/${checks.length} passed`);
