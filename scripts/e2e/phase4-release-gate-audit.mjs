import fs from 'node:fs';
import path from 'node:path';
import { createRequire } from 'node:module';
const root = process.cwd();
const read = p => fs.readFileSync(path.join(root, p), 'utf8');
const exists = p => fs.existsSync(path.join(root, p));
const institutional = read('backend/src/routes/institutional.routes.ts');
const tenant = read('backend/src/services/federation/tenant-access.service.ts');
const roles = read('backend/src/services/federation/institutional-role-policy.ts');
const outbox = read('backend/src/services/federation/outbox.service.ts');
const resource = read('backend/src/services/federation/resource-authentication.service.ts');
const search = read('backend/src/services/federation/search-orchestration.service.ts');
const webhook = read('backend/src/services/federation/webhook-security.service.ts');
const checks = [
  ['Organization role policy is explicit and allowlisted', roles.includes('INSTITUTIONAL_ROLE_PERMISSIONS') && roles.includes('permissionAllowed')],
  ['Institutional roles include security, operations, integration and audit roles', read('backend/src/models/institutional.model.ts').includes('technical_integration_admin') && read('backend/src/models/institutional.model.ts').includes('security_admin')],
  ['Invitation role assignment is checked against inviter role', institutional.includes('canAssignInstitutionalRole(String(owner?.role || ""), input.role)')],
  ['Invitation permissions are constrained by role policy', institutional.includes('validateInstitutionalRolePermissions(input.role, input.permissions)')],
  ['Invitation email is bound to the existing SIMTRACE account', institutional.includes('Invitation email must match the existing SIMTRACE account identity')],
  ['Invitation acceptance is bound to authenticated user and expiry', institutional.includes('userId: uid, status: "invited", inviteExpiresAt: { $gt: new Date() }')],
  ['Tenant resolver requires active verified organization and active member', tenant.includes('status: "active", verificationStatus: "verified"') && tenant.includes('status: "active" })')],
  ['Tenant resolver rejects expired institutional verification', tenant.includes('verificationExpiresAt') && tenant.includes('<= new Date()')],
  ['Effective tenant permissions are role-filtered', tenant.includes('effectiveInstitutionalPermissions')],
  ['Outbox recovers expired worker leases', outbox.includes('WORKER_LEASE_EXPIRED')],
  ['Outbox expires stale pending deliveries', outbox.includes('DELIVERY_EXPIRED')],
  ['Outbox retry uses bounded exponential backoff and jitter', outbox.includes('maxAttempts') && outbox.includes('0.8 + Math.random() * 0.4')],
  ['Webhook verifier signs raw bytes with timestamp', webhook.includes('createHmac("sha256"') && webhook.includes('input.rawBody')],
  ['Webhook verifier uses constant-time comparison', webhook.includes('timingSafeEqual')],
  ['Resource authentication requires a peer certificate', resource.includes('RESOURCE_MTLS_CERTIFICATE_REQUIRED')],
  ['Resource authentication binds identity to approved participant and resource', resource.includes('RESOURCE_TENANT_BINDING_MISMATCH')],
  ['Resource authentication requires unexpired hardware attestation', resource.includes('RESOURCE_HARDWARE_ATTESTATION_REQUIRED') && resource.includes('RESOURCE_ATTESTATION_EXPIRED')],
  ['Authoritative search authorization resolves persisted consent and legal authority', exists('backend/src/services/federation/authoritative-search-authorization.service.ts') && read('backend/src/services/federation/authoritative-search-authorization.service.ts').includes('InstitutionalLegalAuthority.findOne')],
  ['Search planning requires authoritative decision object', search.includes('authorizationDecision: AuthoritativeSearchDecision')],
  ['Search dispatch remains disabled pending certified transport', search.includes('dispatched: false')],
  ['KMS remains fail-closed without a certified provider adapter', read('backend/src/services/federation/kms.provider.ts').includes('FEDERATION_KMS_ADAPTER_UNAVAILABLE')],
  ['Authority routes remain isolated from provider API', !read('backend/src/routes/index.ts').includes('law-enforcement.routes')],
  ['Phase 4 gate register exists', exists('docs/federation/PHASE4_RELEASE_GATE_REGISTER.md')],
];
let failed = 0;
let architectureFailed = 0;
for (const [label, ok] of checks) { console.log(`${ok ? 'PASS' : 'FAIL'} ${label}`); if (!ok) { failed++; architectureFailed++; } }
let ts;
try { const req = createRequire(import.meta.url); ts = req('/opt/nvm/versions/node/v22.16.0/lib/node_modules/typescript/lib/typescript.js'); } catch { ts = null; }
const syntaxFiles = [
  'backend/src/services/federation/institutional-role-policy.ts',
  'backend/src/services/federation/authoritative-search-authorization.service.ts',
  'backend/src/services/federation/resource-authentication.service.ts',
  'backend/src/services/federation/webhook-security.service.ts',
  'backend/src/services/federation/outbox.service.ts',
  'backend/src/services/federation/tenant-access.service.ts',
  'backend/src/services/federation/search-orchestration.service.ts',
  'backend/src/routes/institutional.routes.ts',
  'backend/src/models/federation/phase3Models.ts',
  'backend/src/models/institutional.model.ts',
];
if (ts) {
  let syntaxFailed = 0;
  for (const file of syntaxFiles) {
    const result = ts.transpileModule(read(file), { reportDiagnostics: true, compilerOptions: { target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.ESNext, experimentalDecorators: true } });
    const errors = (result.diagnostics || []).filter(d => d.category === ts.DiagnosticCategory.Error);
    const ok = errors.length === 0;
    console.log(`${ok ? 'PASS' : 'FAIL'} TypeScript syntax ${file}${ok ? '' : ` (${errors.length} errors)`}`);
    if (!ok) { failed++; syntaxFailed++; }
  }
  console.log(`\nPhase 4 audit result: ${checks.length - architectureFailed}/${checks.length} architecture checks; ${syntaxFiles.length - syntaxFailed}/${syntaxFiles.length} TypeScript syntax checks.`);
} else {
  console.log('SKIP TypeScript syntax transpilation: global TypeScript module unavailable');
}
if (!ts) console.log(`\nPhase 4 architecture audit: ${checks.length - architectureFailed}/${checks.length} checks passed; syntax transpilation unavailable.`);
if (failed) process.exitCode = 1;
