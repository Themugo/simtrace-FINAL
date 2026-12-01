import fs from 'node:fs';
import path from 'node:path';

const root = process.cwd();
const backend = path.join(root, 'backend', 'src');
const required = [
  'security/policy.ts', 'security/authorization.middleware.ts', 'security/secrets.ts',
  'security/audit-integrity.ts', 'security/audit.middleware.ts'
];
const failures = [];
for (const file of required) if (!fs.existsSync(path.join(backend, file))) failures.push(`missing ${file}`);
const files = [];
function walk(dir) { for (const entry of fs.readdirSync(dir, {withFileTypes:true})) { const p=path.join(dir,entry.name); if(entry.isDirectory()) walk(p); else if(/\.(ts|tsx)$/.test(entry.name)) files.push(p); } }
walk(backend);
const active = files.filter((f)=>!f.includes(`${path.sep}legacy${path.sep}`));
for (const file of active) {
  const text=fs.readFileSync(file,'utf8');
  if(/console\.(log|warn|error)\s*\(/.test(text)) failures.push(`console logging in ${path.relative(root,file)}`);
  if(/process\.env\.[A-Z0-9_]+\s*=(?!=)/.test(text)) failures.push(`runtime env mutation in ${path.relative(root,file)}`);
  if(/mongodb:\/\/[A-Za-z0-9._%+-]+:[^@/]+@/i.test(text)) failures.push(`hard-coded MongoDB credentials in ${path.relative(root,file)}`);
}
// SIMTRACE intentionally uses MongoDB for operational domain persistence and
// PostgreSQL for canonical commercial/accounting ledgers. Both connections must
// remain explicitly configured and must never be conflated.
const mongoConfig = fs.readFileSync(path.join(root,'backend','src','config','database.ts'),'utf8');
const postgresConfigPath = path.join(root,'backend','src','db','postgres.ts');
if (!/mongoose\.connect/.test(mongoConfig) || !/DATABASE_URL|MONGO_URI/.test(mongoConfig)) failures.push('MongoDB operational connection contract missing');
if (!fs.existsSync(postgresConfigPath) || !/POSTGRES_URL/.test(fs.readFileSync(postgresConfigPath,'utf8'))) failures.push('PostgreSQL commercial ledger connection contract missing');
const migration = path.join(root,'supabase','migrations','20260917045000_infra09_security_compliance.sql');
if (!fs.existsSync(migration)) failures.push('missing INFRA-09 migration');
console.log(JSON.stringify({phase:'INFRA-09', filesScanned:active.length, failures, status:failures.length?'FAIL':'PASS'}, null, 2));
process.exitCode = failures.length ? 1 : 0;
