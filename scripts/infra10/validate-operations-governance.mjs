import fs from 'node:fs';
import path from 'node:path';

const root = process.cwd();
const required = [
  'backend/src/config/release.ts',
  'backend/src/config/operational-config.ts',
  'supabase/migrations/20260917050000_infra10_operations_governance.sql',
  'config/production.env.template',
  'docs/INFRA-10-PRODUCTION-OPERATIONS-GOVERNANCE.md',
  'docs/infra10/RELEASE-CHECKLIST.md',
  'docs/infra10/INCIDENT-RESPONSE.md',
  'docs/infra10/SECRET-ROTATION.md',
  'docs/infra10/BACKUP-RETENTION.md',
];
const failures = [];
for (const file of required) if (!fs.existsSync(path.join(root, file))) failures.push(`missing: ${file}`);
const forbidden = [/sk_live_[A-Za-z0-9]+/g, /AKIA[0-9A-Z]{16}/g, /-----BEGIN (RSA |EC |OPENSSH )?PRIVATE KEY-----/g];
function walk(dir) {
  const out = [];
  for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
    const p = path.join(dir, e.name);
    if (e.isDirectory() && !['node_modules','.git','dist'].includes(e.name)) out.push(...walk(p));
    else if (/\.(ts|tsx|js|mjs|sql|yml|yaml|json|md|env|template)$/.test(e.name)) out.push(p);
  }
  return out;
}
for (const file of walk(root)) {
  const text = fs.readFileSync(file, 'utf8');
  for (const re of forbidden) if (re.test(text)) failures.push(`possible committed secret: ${path.relative(root, file)}`);
}
const migration = fs.readFileSync(path.join(root, 'supabase/migrations/20260917050000_infra10_operations_governance.sql'), 'utf8');
for (const token of ['deployment_releases','production_changes','access_reviews','privileged_account_reviews','retention_policies']) {
  if (!migration.includes(`create table if not exists ${token}`)) failures.push(`migration missing table: ${token}`);
}
console.log(JSON.stringify({ phase:'INFRA-10', checks: required.length + 5, failures, status: failures.length ? 'FAIL' : 'PASS' }, null, 2));
process.exitCode = failures.length ? 1 : 0;
