import fs from "node:fs";
import path from "node:path";
const root = process.cwd();
const read = (p) => fs.readFileSync(path.join(root,p),"utf8");
const checks = [];
function check(name, condition, detail) { checks.push({name,passed:!!condition,detail}); }
const providerRoutes = read("backend/src/routes/index.ts");
check("Provider does not import institutional route modules", !/institutional\.routes|law-enforcement\.routes/.test(providerRoutes), "Provider route registry inspected.");
check("Provider does not mount institutional route prefixes", !/use\(["']\/(institutional|law-enforcement)["']/.test(providerRoutes), "Provider route registry inspected.");
const authorityApp = read("backend/src/authority.app.ts");
check("Authority app has independent route composition", /createAuthorityRouter/.test(authorityApp), "Dedicated Express composition exists.");
const authorityServer = read("backend/src/authority.server.ts");
check("Authority startup requires explicit readiness gate", /AUTHORITY_DATA_PLANE_READY/.test(authorityServer), "Startup fails closed by default.");
check("Authority entry point does not import provider default DB", !/connectDatabase|config\/database/.test(authorityServer), "Authority entry point inspected.");
const plane = read("backend/src/services/law-enforcement/sovereignty/providerBoundary.ts");
check("Authority runtime remains blocked pending cutover", /not yet eligible for startup/.test(plane), "Existing fail-closed runtime guard retained.");
check("Provider rejects authority credentials", /assertProviderEnvironmentIsolated/.test(plane), "Environment boundary retained.");
const modelDir = path.join(root,"backend/src/models");
const files = fs.readdirSync(modelDir).filter(f=>f.endsWith(".model.ts"));
const institutional = files.filter(f=>/lawEnforcement|policeInvestigation|institutional|deviceEvidence|evidenceCustody|notificationOutbox/i.test(f));
const globalModels = [];
for (const f of institutional) {
 const s=fs.readFileSync(path.join(modelDir,f),"utf8");
 if (/mongoose\.model\s*</.test(s) || /mongoose\.models\./.test(s)) globalModels.push(f);
}
check("Institutional models fully rebound to authority connection", globalModels.length===0, globalModels.length ? `BLOCKED: default-connection model registration remains in ${globalModels.join(", ")}` : "No default model registration found.");
const failed=checks.filter(x=>!x.passed);
console.log(JSON.stringify({total:checks.length,passed:checks.length-failed.length,failed:failed.length,checks},null,2));
if(failed.length) process.exitCode=1;
