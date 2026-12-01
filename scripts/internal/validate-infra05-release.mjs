import fs from 'node:fs';
import path from 'node:path';

const required = [
  'supabase/migrations/20260917010000_postgres_canonical.sql',
  'supabase/migrations/20260917020000_infra03_persistence_hardening.sql',
  'backend/src/repositories/registry.ts',
  'backend/src/repositories/transaction.ts',
  'backend/src/routes/health.routes.ts',
  'backend/src/controllers/health.controller.ts',
  'scripts/db/apply-migrations.mjs',
];
const missing = required.filter((f) => !fs.existsSync(path.resolve(f)));
if (missing.length) { console.error('Missing release-gate files:\n' + missing.join('\n')); process.exit(1); }
const pkg = JSON.parse(fs.readFileSync('backend/package.json','utf8'));
if (pkg.engines?.node !== '22.x') { console.error('Backend Node engine is not pinned to 22.x'); process.exit(1); }
if (fs.existsSync('backend/src/repositories/postgres.repository.ts')) { console.error('Legacy PostgresRepository facade still exists'); process.exit(1); }
console.log('PASS: INFRA-05 release structure checks.');
console.log('Live DB, Redis, build, test, RLS and deployment checks require the real staging environment and are intentionally not simulated here.');
