import fs from 'node:fs/promises';
import path from 'node:path';

const root = process.cwd();
const backendSrc = path.join(root, 'backend', 'src');
const repositoryRoot = path.join(backendSrc, 'repositories');
const forbiddenImports = [
  /from\s+["'][^"']*mongoose[^"']*["']/i,
  /require\(\s*["'][^"']*mongoose[^"']*["']\s*\)/i,
];
const directDbImport = /from\s+["'][^"']*(?:\/db\/postgres|pg)["']/;

async function walk(dir) {
  const out = [];
  for (const entry of await fs.readdir(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) out.push(...await walk(full));
    else if (entry.name.endsWith('.ts')) out.push(full);
  }
  return out;
}

const files = await walk(backendSrc);
const violations = [];
for (const file of files) {
  const text = await fs.readFile(file, 'utf8');
  const rel = path.relative(root, file);
  if (!rel.startsWith(path.relative(root, repositoryRoot))) {
    if (directDbImport.test(text) && rel !== 'backend/src/db/postgres.ts') violations.push(`${rel}: direct PostgreSQL import outside repositories`);
    if (forbiddenImports.some((r) => r.test(text))) violations.push(`${rel}: legacy persistence import`);
  }
}

const migration = await fs.readFile(path.join(root, 'supabase/migrations/20260917020000_infra03_persistence_hardening.sql'), 'utf8');
for (const required of ['enable row level security', 'idx_memberships_user_status_org']) {
  if (!migration.toLowerCase().includes(required.toLowerCase())) {
    throw new Error(`INFRA-03 hardening migration missing expected marker: ${required}`);
  }
}
const runner = await fs.readFile(path.join(root, 'scripts/db/apply-migrations.mjs'), 'utf8');
if (!runner.includes('pg_advisory_lock')) throw new Error('Migration runner is missing advisory-lock serialization');
if (!runner.includes('Migration checksum changed after application')) throw new Error('Migration runner is missing checksum enforcement');

if (violations.length) {
  console.error(violations.join('\n'));
  process.exit(1);
}
console.log(`INFRA-03 static validation passed: ${files.length} backend TypeScript files inspected; no persistence-boundary violations found.`);
