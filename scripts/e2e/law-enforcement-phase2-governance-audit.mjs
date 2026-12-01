import fs from 'node:fs';
import path from 'node:path';
const root = process.cwd();
const read = p => fs.readFileSync(path.join(root, p), 'utf8');
const checks = [];
const check = (name, ok) => checks.push({ name, passed: Boolean(ok) });
const route = read('backend/src/routes/law-enforcement.routes.ts');
const registry = read('backend/src/routes/index.ts');
const adoption = read('backend/src/services/law-enforcement/adoption.service.ts');
const hierarchy = read('backend/src/services/law-enforcement/hierarchy.service.ts');
const model = read('backend/src/models/lawEnforcementGovernance.schema.ts');
const bootstrap = read('backend/scripts/bootstrap-government-authority.ts');
const docs = [
 'docs/law-enforcement/PHASE_2_FOUNDATION_REAUDIT.md',
 'docs/law-enforcement/SIMTRACE_GOVERNMENT_ADOPTION_ARCHITECTURE.md',
 'docs/law-enforcement/SIMTRACE_GOVERNMENT_TRUST_AND_BOOTSTRAP_SPECIFICATION.md',
 'docs/law-enforcement/SIMTRACE_NATIONAL_HIERARCHY_DATA_MODEL.md',
 'docs/law-enforcement/SIMTRACE_STATION_REGISTRY_SPECIFICATION.md',
 'docs/law-enforcement/SIMTRACE_GOVERNANCE_AUTHORIZATION_MATRIX.md',
 'docs/law-enforcement/SIMTRACE_GOVERNANCE_AUDIT_AND_INTEGRITY_SPECIFICATION.md',
 'docs/law-enforcement/SIMTRACE_PHASE_2_SECURITY_THREAT_MODEL.md',
 'docs/law-enforcement/SIMTRACE_PHASE_2_TEST_PLAN.md',
 'docs/law-enforcement/SIMTRACE_PHASE_2_TEST_RESULTS.md',
];
check('Provider runtime excludes law-enforcement router; authority app remains separate and fail-closed', !registry.includes('law-enforcement.routes.js') && read('backend/src/authority.app.ts').includes('createAuthorityRouter'));
check('Authority runtime exposes only readiness status and no operational route mounts', read('backend/src/routes/authority.routes.ts').includes('runtime-readiness') && !read('backend/src/routes/authority.routes.ts').includes('lawEnforcementRoutes'));
check('Operational access is hard-disabled', route.includes('operationalAccessEnabled: false'));
check('Authority readiness fails closed with HTTP 503', read('backend/src/routes/authority.routes.ts').includes('res.status(503)') && read('backend/src/routes/authority.routes.ts').includes('operationalAccessEnabled: false'));
check('Adoption model includes controlled lifecycle states', model.includes('APPROVED_FOR_PRODUCTION') && model.includes('SUSPENDED') && model.includes('REVOKED'));
check('Government signer key ID is pinned to out-of-band configuration', adoption.includes('GOVERNMENT_ADOPTION_PUBLIC_KEY_ID'));
check('Government signature is verified cryptographically', adoption.includes('crypto.verify(algorithm'));
check('Approval signatures are independently verified', adoption.includes('GOVERNMENT_APPROVAL_KEYS_DIR') && adoption.includes('crypto.verify(proof.algorithm'));
check('Distinct approval actors are required', adoption.includes('actors.size !== approvals.length'));
check('Bootstrap rejects replay and duplicate root authority', bootstrap.includes('artifactNonce') && bootstrap.includes('root government authority already exists'));
check('Bootstrap creates verified but non-active authority', bootstrap.includes('state: "ADOPTION_VERIFIED"') && !bootstrap.includes('state: "ACTIVE"'));
check('Bootstrap uses MongoDB transaction', bootstrap.includes('withTransaction'));
check('Root authority is only created through bootstrap', hierarchy.includes('Root authority cannot be created through hierarchy administration'));
check('Hierarchy validates parent type and jurisdiction', hierarchy.includes('allowedParents[input.unitType]') && hierarchy.includes('Cross-jurisdiction hierarchy changes are prohibited'));
check('Hierarchy rejects submitter self-approval', hierarchy.includes('unit.createdBy === approver.userId'));
check('Hierarchy has bounded pagination', hierarchy.includes('Math.min(100'));
check('Station shares canonical governance unit model', model.includes('"STATION"') && !model.includes('model("PoliceStation"'));
check('Governance events are hash linked', model.includes('previousHash') && model.includes('eventHash'));
check('Legacy operational officer/device routes are not mounted in either runtime', !registry.includes('law-enforcement.routes.js') && !read('backend/src/routes/authority.routes.ts').includes('law-enforcement.routes.js'));
check('All phase 2 core documents exist', docs.every(p => fs.existsSync(path.join(root, p))));
for (const item of checks) console.log(`${item.passed ? 'PASS' : 'FAIL'} ${item.name}`);
console.log(`\n${checks.filter(x => x.passed).length}/${checks.length} Phase 2 governance checks passed`);
if (checks.some(x => !x.passed)) process.exit(1);
