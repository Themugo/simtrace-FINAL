import fs from 'node:fs';
import path from 'node:path';
const root = process.cwd();
const read = p => fs.readFileSync(path.join(root, p), 'utf8');
const checks = [
  ['Phase 3 metadata models exist', fs.existsSync(path.join(root,'backend/src/models/federation/phase3Models.ts'))],
  ['Institutional invitations use hashed one-time token metadata', read('backend/src/models/federation/phase3Models.ts').includes('tokenHash') && read('backend/src/models/federation/phase3Models.ts').includes('select: false')],
  ['Managed key metadata references external provider and hides public key by default', read('backend/src/models/federation/phase3Models.ts').includes('providerKeyRef') && read('backend/src/models/federation/phase3Models.ts').includes('publicKeyPem: { type: String, required: true, select: false }')],
  ['Resource identities are participant and resource bound', read('backend/src/models/federation/phase3Models.ts').includes('resourceId: { type: ObjectId, ref: "DetectionResource"')],
  ['Outbox supports lease and bounded attempts', read('backend/src/models/federation/phase3Models.ts').includes('leaseUntil') && read('backend/src/models/federation/phase3Models.ts').includes('maxAttempts')],
  ['Search dispatch decisions are unique per participant', read('backend/src/models/federation/phase3Models.ts').includes('searchDispatchSchema.index({ searchId: 1, participantId: 1 }, { unique: true })')],
  ['KMS adapter fails closed when not configured', read('backend/src/services/federation/kms.provider.ts').includes('FEDERATION_KMS_NOT_CONFIGURED')],
  ['Configured but unsupported KMS provider fails closed', read('backend/src/services/federation/kms.provider.ts').includes('FEDERATION_KMS_ADAPTER_UNAVAILABLE')],
  ['Tenant resolver uses persisted active membership and organization status', read('backend/src/services/federation/tenant-access.service.ts').includes('status: "active", verificationStatus: "verified"') && read('backend/src/services/federation/tenant-access.service.ts').includes('InstitutionalMember.findOne')],
  ['Outbox worker atomically leases due rows', read('backend/src/services/federation/outbox.service.ts').includes('findOneAndUpdate') && read('backend/src/services/federation/outbox.service.ts').includes('status: "leased"')],
  ['Outbox retry is bounded', read('backend/src/services/federation/outbox.service.ts').includes('attempts >= row.maxAttempts')],
  ['Search orchestration requires persisted authoritative consent/legal authorization', read('backend/src/services/federation/authoritative-search-authorization.service.ts').includes('InstitutionalAuthorization.findOne') && read('backend/src/services/federation/authoritative-search-authorization.service.ts').includes('InstitutionalLegalAuthority.findOne')],
  ['Search orchestration discovers only approved participants and grants', read('backend/src/services/federation/search-orchestration.service.ts').includes('status: "approved"') && read('backend/src/services/federation/search-orchestration.service.ts').includes('FederationCapabilityGrant.find')],
  ['Search planner does not dispatch', read('backend/src/services/federation/search-orchestration.service.ts').includes('dispatched: false')],
  ['Provider API retains isolated federation route', read('backend/src/routes/index.ts').includes('apiRouter.use("/federation", federationRoutes)')],
  ['Law enforcement portal remains preview-only', read('app/law-enforcement/detection/page.tsx').toLowerCase().includes('preview') || read('components/federation/FederationWorkspace.tsx').toLowerCase().includes('preview')],
  ['Telecom workspace explicitly avoids claiming live network integration', read('app/institutional/telecom/detection/page.tsx').includes('no live network adapter')],
  ['Insurance workspace remains gated', read('app/institutional/insurance/detection/page.tsx').includes('preview')],
  ['No law-enforcement legacy route mounted in provider API', !read('backend/src/routes/index.ts').includes('law-enforcement.routes')],
  ['Authority server remains separately declared', fs.existsSync(path.join(root,'backend/src/authority.server.ts'))],
];
let failed=0;
for (const [name, ok] of checks) { console.log(`${ok?'PASS':'FAIL'} ${name}`); if(!ok) failed++; }
console.log(`\n${checks.length-failed}/${checks.length} Phase 3 architecture checks passed`);
if(failed) process.exitCode=1;
