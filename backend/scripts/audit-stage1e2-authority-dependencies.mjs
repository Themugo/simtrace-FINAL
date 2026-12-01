import fs from "node:fs";
import path from "node:path";

const root = path.resolve(process.cwd(), "src");
const targets = [
  "services/law-enforcement/adoption.service.ts",
  "services/law-enforcement/hierarchy.service.ts",
  "services/law-enforcement/officer-governance.service.ts",
  "services/law-enforcement/investigation.service.ts",
];
const forbidden = [
  /from\s+["'][^"']*models\/lawEnforcementGovernance\.model/,
  /from\s+["'][^"']*models\/lawEnforcementOfficer\.model/,
  /from\s+["'][^"']*models\/policeInvestigationCase\.model/,
  /from\s+["'][^"']*models\/device\.model/,
  /from\s+["'][^"']*models\/lostDeviceReport\.model/,
  /mongoose\.startSession\s*\(/,
  /mongoose\.connection\b/,
];
let failures = 0;
for (const relative of targets) {
  const file = path.join(root, relative);
  if (!fs.existsSync(file)) {
    console.error(`MISSING ${relative}`);
    failures++;
    continue;
  }
  const lines = fs.readFileSync(file, "utf8").split(/\r?\n/);
  lines.forEach((line, index) => {
    if (forbidden.some((pattern) => pattern.test(line))) {
      console.error(`${relative}:${index + 1}: forbidden legacy persistence dependency: ${line.trim()}`);
      failures++;
    }
  });
}
if (failures) {
  console.error(`Stage 1E completion architecture guard FAILED: ${failures} legacy dependency occurrence(s) remain.`);
  process.exitCode = 1;
} else {
  console.log("Stage 1E completion architecture guard PASSED.");
}
