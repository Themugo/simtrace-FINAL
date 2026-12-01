import fs from "node:fs";
import path from "node:path";

const root = path.resolve(process.cwd(), "src");
const read = (relative) => fs.readFileSync(path.join(root, relative), "utf8");
const checks = [];
const check = (name, condition, detail = "") => checks.push({ name, passed: Boolean(condition), detail });

const providerRoutes = read("routes/index.ts");
const authorityServer = read("authority.server.ts");
const authorityApp = read("authority.app.ts");
const authorityRoutes = read("routes/authority.routes.ts");
const readiness = read("services/law-enforcement/sovereignty/authorityReadiness.ts");
const dataPlane = read("services/law-enforcement/sovereignty/authorityDataPlane.ts");
const registry = read("models/authority/authorityModels.ts");
const dependencies = read("services/law-enforcement/sovereignty/authorityDependencies.ts");
const storage = read("services/law-enforcement/sovereignty/authorityObjectStorage.ts");
const crypto = read("services/law-enforcement/sovereignty/authorityCrypto.ts");

check("provider API does not import or mount Law Enforcement router",
  !/law-enforcement\.routes/.test(providerRoutes) && !/apiRouter\.use\([^\n]*law-enforcement/i.test(providerRoutes));
check("authority runtime uses dedicated authority data-plane connection",
  /connectAuthorityDataPlane/.test(authorityServer) && /createConnection/.test(dataPlane));
check("authority database enforces TLS and database-name verification",
  /tls:\s*true/.test(dataPlane) && /expectedDatabaseName/.test(dataPlane) && /actualName !== validated.expectedDatabaseName/.test(dataPlane));
check("authority repositories are constructed from supplied authority models",
  /createAuthorityModels\(connection\)/.test(dependencies) && /createAuthorityRepositories\(models\)/.test(dependencies));
check("authority registry does not import provider-global model modules",
  !/models\/(?:device|lostDeviceReport|auditLog|notificationOutbox|deviceEvidence|evidenceCustodyEvent)\.model/.test(registry));
check("authority storage fails closed without authority adapter",
  /requireAuthorityStorage/.test(storage) && /if \(!storage\) throw/.test(storage));
check("KMS requires injected provider and test provider is explicitly test-only",
  /provider\.encrypt/.test(crypto) && /Test-only key provider/.test(crypto));
check("authority runtime remains fail-closed pending full cutover",
  /AUTHORITY_DATA_PLANE_READY/.test(authorityServer) && /remains blocked/.test(authorityServer));
check("authority readiness evaluates all critical dependencies and adoption/release gates",
  /canonicalResolver/.test(readiness) && /evidenceStorage/.test(readiness) && /notificationDelivery/.test(readiness) && /productionReleaseApproved/.test(readiness));
check("authority API readiness is separate from process liveness",
  /runtime-readiness/.test(authorityRoutes) && /\/live/.test(authorityApp));
check("authority readiness never enables access while adapters are unconfigured",
  /createUnconfiguredAuthorityReadiness/.test(authorityRoutes) && /operationalAccessEnabled:\s*false/.test(authorityRoutes));
check("provider and authority apps are separately composed",
  /createAuthorityRouter/.test(authorityApp) && !/createAuthorityApp/.test(read("app.ts")));

for (const item of checks) {
  console.log(`${item.passed ? "PASS" : "FAIL"} ${item.name}${item.detail ? ` — ${item.detail}` : ""}`);
}
const failed = checks.filter((item) => !item.passed);
console.log(`RESULT ${checks.length - failed.length}/${checks.length} passed`);
if (failed.length) process.exitCode = 1;
