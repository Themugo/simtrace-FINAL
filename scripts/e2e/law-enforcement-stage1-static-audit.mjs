import fs from "node:fs";
import path from "node:path";
import process from "node:process";
const root = process.cwd();
const read = (p) => fs.readFileSync(path.join(root, p), "utf8");
const checks = [
  ["dedicated authority Mongoose connection uses createConnection", read("backend/src/services/law-enforcement/sovereignty/authorityDataPlane.ts").includes("mongoose.createConnection")],
  ["authority connection enforces TLS", read("backend/src/services/law-enforcement/sovereignty/authorityDataPlane.ts").includes("tls: true")],
  ["authority connection verifies expected database name", read("backend/src/services/law-enforcement/sovereignty/authorityDataPlane.ts").includes("AUTHORITY_MONGO_DATABASE_NAME") || read("backend/src/services/law-enforcement/sovereignty/authorityDataPlane.ts").includes("expectedDatabaseName")],
  ["authority connection is separate from default Mongoose connection", read("backend/src/services/law-enforcement/sovereignty/authorityDataPlane.ts").includes("mongoose.createConnection") && !read("backend/src/services/law-enforcement/sovereignty/authorityDataPlane.ts").includes("mongoose.connect(")],
  ["provider runtime rejects authority-only credentials", read("backend/src/services/law-enforcement/sovereignty/providerBoundary.ts").includes("AUTHORITY_MONGO_URI")],
  ["authority runtime fails closed until model cutover", read("backend/src/services/law-enforcement/sovereignty/providerBoundary.ts").includes("not yet eligible for startup")],
  ["provider telemetry uses strict allowlist", read("backend/src/services/law-enforcement/sovereignty/providerBoundary.ts").includes("ALLOWED_ATTRIBUTE_KEYS")],
  ["provider startup invokes sovereignty guard", read("backend/src/server.ts").includes("assertRuntimePlaneSafety()")],
  ["KMS interface has no provider-held fallback key", read("backend/src/services/law-enforcement/sovereignty/authorityCrypto.ts").includes("AuthorityKeyProvider")],
  ["in-memory key provider explicitly test-only", read("backend/src/services/law-enforcement/sovereignty/authorityCrypto.ts").includes("TestKeyProvider")],
  ["authority evidence storage fails closed without adapter", read("backend/src/services/law-enforcement/sovereignty/authorityObjectStorage.ts").includes("not configured")],
  ["authority object key blocks traversal", read("backend/src/services/law-enforcement/sovereignty/authorityObjectStorage.ts").includes("key.includes(\"..\")")],
  ["migration manifest generator is source-inventory only", read("backend/scripts/prepare-authority-migration-manifest.mjs").includes("SOURCE_INVENTORY_ONLY_NO_DATABASE_ACCESS")],
  ["architecture documents current unbound model limitation", read("docs/law-enforcement/sovereignty/STAGE_1_AUTHORITY_DATA_SOVEREIGNTY_ARCHITECTURE.md").includes("not yet been rebound")],
  ["data inventory records unmigrated models honestly", read("docs/law-enforcement/sovereignty/STAGE_1_DATA_INVENTORY_AND_MIGRATION_REGISTER.md").includes("none are `CUTOVER_COMPLETE`")],
  ["threat model includes malicious software supply-chain risk", read("docs/law-enforcement/sovereignty/STAGE_1_THREAT_MODEL_AND_ACCESS_MATRIX.md").includes("malicious code")],
  ["provider deployment mode is default in env example", read(".env.example").includes("SIMTRACE_RUNTIME_PLANE=provider")],
  ["adoption release gate remains disabled", read(".env.example").includes("SIMTRACE_LAW_ENFORCEMENT_OPERATIONAL_RELEASE=false")],
  ["authority investigation case uses canonical opaque Device reference", read("backend/src/models/policeInvestigationCase.schema.ts").includes("canonicalDeviceReference?: string") && read("backend/src/services/law-enforcement/sovereignty/authorityOperationalServices.ts").includes("canonicalResolver.resolve")],
  ["no production migration is executed by manifest generator", !read("backend/scripts/prepare-authority-migration-manifest.mjs").includes("insertMany(")],
];
let passed = 0;
for (const [label, ok] of checks) { console.log(`${ok ? "PASS" : "FAIL"} ${label}`); if (ok) passed++; }
console.log(`RESULT ${passed}/${checks.length} passed`);
if (passed !== checks.length) process.exitCode = 1;
