import fs from "node:fs";
import path from "node:path";
import process from "node:process";

const root = process.cwd();
const read = (p) => fs.readFileSync(path.join(root, p), "utf8");
const checks = [
  ["provider API excludes law-enforcement routes while authority shell remains fail-closed", !read("backend/src/routes/index.ts").includes('apiRouter.use("/law-enforcement", lawEnforcementRoutes)') && read("backend/src/routes/authority.routes.ts").includes("createUnconfiguredAuthorityReadiness") && read("backend/src/routes/authority.routes.ts").includes("operationalAccessEnabled: false")],
  ["hierarchy service exists for reuse", fs.existsSync(path.join(root, "backend/src/services/law-enforcement/hierarchy.service.ts"))],
  ["GovernanceUnit already models station hierarchy", read("backend/src/models/lawEnforcementGovernance.schema.ts").includes('"STATION"')],
  ["officer identity model already exists", fs.existsSync(path.join(root, "backend/src/models/lawEnforcementOfficer.model.ts"))],
  ["investigation case uses canonical opaque Device reference", read("backend/src/models/policeInvestigationCase.schema.ts").includes("canonicalDeviceReference?: string")],
  ["investigation case uses opaque originating incident reference", read("backend/src/models/policeInvestigationCase.schema.ts").includes("sourceIncidentReference?: string")],
  ["hierarchy service is not yet mounted in law-enforcement routes", !read("backend/src/routes/law-enforcement.routes.ts").includes("hierarchy.service")],
  ["adoption service deliberately keeps operational access disabled", read("backend/src/services/law-enforcement/adoption.service.ts").includes("operationalAccessEnabled: false")],
  ["law-enforcement frontend uses unified non-operational workstation", read("app/law-enforcement/page.tsx").includes("LawEnforcementWorkstation")],
  ["police dashboard is a compatibility alias to unified workstation", read("app/police/dashboard/page.tsx").includes("LawEnforcementWorkstation")],
  ["no station-specific profile model currently exists", !fs.existsSync(path.join(root, "backend/src/models/policeStation.model.ts"))],
  ["authority connection factory exists but full model cutover remains incomplete", read("backend/src/services/law-enforcement/sovereignty/authorityDataPlane.ts").includes("mongoose.createConnection") && read("backend/src/models/lawEnforcementOfficer.model.ts").includes("mongoose.model") ],
  ["provider/authority isolation test suite exists", fs.existsSync(path.join(root, "backend/src/__tests__/authority-provider-isolation.test.ts"))],
  ["Stage 0 audit report exists", fs.existsSync(path.join(root, "docs/law-enforcement/STAGE_0_FOUNDATION_REAUDIT_AND_BUILD_MAP.md"))],
];
let passed = 0;
for (const [label, ok] of checks) {
  console.log(`${ok ? "PASS" : "FAIL"} ${label}`);
  if (ok) passed++;
}
console.log(`RESULT ${passed}/${checks.length} passed`);
if (passed !== checks.length) process.exitCode = 1;
