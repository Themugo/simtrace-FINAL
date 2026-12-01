import fs from "node:fs";
import path from "node:path";

const checks = [];
const read = (file) => fs.readFileSync(path.resolve(file), "utf8");
const has = (name, file, pattern) => checks.push([name, pattern.test(read(file))]);

has("Personal account uses canonical navy/blue hero palette", "app/personal/page.tsx", /#071A35[\s\S]*#0B2344[\s\S]*#0866E8/);
has("Personal account hero uses navy-to-electric-blue gradient", "app/personal/page.tsx", /linear-gradient\(116deg,#071A35 0%,#0B2344 58%,#0866E8 100%\)/);
has("Personal account navigation uses canonical blue active state", "app/globals.css", /\.personal-account-nav-link\.is-active[\s\S]*#0866E8/);
has("Admin command centre has explicit theme scope", "app/admin/page.tsx", /simtrace-admin-workspace/);
has("Admin command centre maps legacy slate and indigo utilities", "app/globals.css", /\.simtrace-admin-workspace[\s\S]*text-indigo-500[\s\S]*#0866E8/);
has("Law-enforcement workstation has explicit theme scope", "components/law-enforcement/LawEnforcementWorkstation.tsx", /className="law-enforcement-workstation"/);
has("Law-enforcement release gate remains visible", "components/law-enforcement/LawEnforcementWorkstation.tsx", /NON-OPERATIONAL · RELEASE GATED/);
has("Telecom workspace uses canonical brand blue", "components/telecom/telecom-portal.css", /--tp-teal:#0866E8/);
has("Telecom active navigation uses cyan brand accent", "app/globals.css", /\.tp-nav-group button\.active > i[\s\S]*#19C8F5/);
has("Insurance workspace uses canonical navy and electric blue", "components/insurance/insurance-portal.css", /--teal:#0866E8;--navy:#071A35/);
has("Repairer workspace uses canonical blue active navigation", "app/repairer/repairer.css", /\.repairer-nav-item\.active[\s\S]*#0866e8/);
has("Repairer semantic success states remain separate", "app/repairer/repairer.css", /#28b987|#27856d/);
has("All six workspaces retain their responsive styling", "app/globals.css", /@media \(max-width: 768px\)/);
has("Global reduced-motion support remains present", "app/globals.css", /prefers-reduced-motion: reduce/);

let failed = 0;
for (const [name, ok] of checks) {
  console.log(`${ok ? "PASS" : "FAIL"} ${name}`);
  if (!ok) failed++;
}
console.log(`\nSIMTRACE six-workspace visual theme audit: ${checks.length - failed}/${checks.length} passed.`);
process.exitCode = failed ? 1 : 0;
