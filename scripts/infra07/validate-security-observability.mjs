#!/usr/bin/env node
import fs from "node:fs";
import path from "node:path";

const root = path.resolve(new URL("../..", import.meta.url).pathname);
const backend = path.join(root, "backend", "src");
const failures = [];

function walk(dir) {
  return fs.readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
    const full = path.join(dir, entry.name);
    return entry.isDirectory() ? walk(full) : [full];
  });
}

const files = walk(backend).filter((f) => /\.(ts|tsx)$/.test(f));
for (const file of files) {
  const text = fs.readFileSync(file, "utf8");
  if (/console\.(log|error|warn)\s*\(/.test(text)) failures.push(`console logging: ${path.relative(root, file)}`);
  if (/process\.env\.(POSTGRES_URL|DATABASE_URL|REDIS_URL)\s*=/.test(text)) failures.push(`runtime secret assignment: ${path.relative(root, file)}`);
  if (/mongoose|mongodb\s*\.connect/i.test(text) && !file.includes(`${path.sep}legacy${path.sep}`)) failures.push(`legacy persistence reference: ${path.relative(root, file)}`);
}

const envExample = fs.readFileSync(path.join(root, "backend", ".env.example"), "utf8");
if (!/^METRICS_TOKEN=/m.test(envExample)) failures.push("METRICS_TOKEN missing from backend/.env.example");

const required = [
  "backend/src/observability/metrics.ts",
  "backend/src/routes/observability.routes.ts",
  "docs/INFRA-07-SECURITY-OBSERVABILITY.md",
];
for (const rel of required) if (!fs.existsSync(path.join(root, rel))) failures.push(`missing: ${rel}`);

if (failures.length) {
  console.error("INFRA-07 validation: FAIL");
  for (const failure of failures) console.error(`- ${failure}`);
  process.exit(1);
}
console.log(`INFRA-07 validation: PASS (${files.length} TypeScript files scanned)`);
