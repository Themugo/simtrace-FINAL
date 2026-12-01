import fs from "node:fs";
import path from "node:path";
import process from "node:process";
const root = process.cwd();
const read = (p) => fs.readFileSync(path.join(root, p), "utf8");
const exists = (p) => fs.existsSync(path.join(root, p));
const app = read("src/App.tsx");
const shared = read("components/law-enforcement/LawEnforcementWorkstation.tsx");
const routes = read("backend/src/routes/index.ts");
const authorityServer = read("backend/src/authority.server.ts");
const providerBoundary = read("backend/src/services/law-enforcement/sovereignty/providerBoundary.ts");
const fieldPage = read("app/field/page.tsx");
const checks = [
  ["one shared Law Enforcement workstation component exists", exists("components/law-enforcement/LawEnforcementWorkstation.tsx")],
  ["main Law Enforcement page uses the shared workstation", read("app/law-enforcement/page.tsx").includes("LawEnforcementWorkstation")],
  ["cases page is a section of the same workstation", read("app/law-enforcement/cases/page.tsx").includes('initialSection="investigations"')],
  ["police dashboard is a compatibility alias to the same workstation", read("app/police/dashboard/page.tsx").includes("LawEnforcementWorkstation")],
  ["field route is a compatibility alias into My Workspace", fieldPage.includes('initialSection="workspace"')],
  ["field UI no longer imports the mock mobile field service", !fieldPage.includes("MobileFieldService")],
  ["shared workstation identifies non-operational release state", shared.includes("NON-OPERATIONAL") && shared.includes("RELEASE GATED")],
  ["shared workstation contains the ten intended navigation sections", ["command", "workspace", "devices", "investigations", "evidence", "recovery", "location", "command-governance", "audit", "account"].every((id) => shared.includes(`id: "${id}"`))],
  ["shared workstation does not contain fabricated operational IDs or coordinates", !/user-inspect-doe|org-police-01|-1\.286389|s3:\/\//.test(shared)],
  ["shared workstation does not claim cloud sync or fabricated hashes", !/synced to cloud|hash_sha256_|e3b0c442/.test(shared)],
  ["legacy field mock service retired", !exists("services/mobileField.service.ts")],
  ["legacy field mock-only test retired", !exists("__tests__/mobileField.test.ts")],
  ["provider API does not mount legacy Law Enforcement router", !routes.includes('apiRouter.use("/law-enforcement", lawEnforcementRoutes)')],
  ["authority server continues to fail closed before operational listen", authorityServer.includes("Authority runtime startup remains blocked")],
  ["provider boundary still rejects premature authority runtime", providerBoundary.includes("not yet eligible for startup")],
  ["implementation record documents non-operational scope and blockers", exists("docs/law-enforcement/implementation/UNIFIED_WORKSTATION_EXECUTION_20261129.md")],
  ["App route dispatcher maps /field to the compatibility page", app.includes("cleanPath === '/field'") && app.includes("PageComponent = FieldOperationsPage")],
];
let passed = 0;
for (const [label, ok] of checks) { console.log(`${ok ? "PASS" : "FAIL"} ${label}`); if (ok) passed++; }
console.log(`RESULT ${passed}/${checks.length} passed`);
if (passed !== checks.length) process.exitCode = 1;
