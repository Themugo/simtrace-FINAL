import fs from 'node:fs';
import path from 'node:path';

const root = process.cwd();
const failures = [];
const env = process.env;
if ((env.NODE_ENV || 'development') === 'production') {
  for (const key of ['POSTGRES_URL','REDIS_URL','SUPABASE_URL','SUPABASE_ANON_KEY','FRONTEND_URL','METRICS_TOKEN']) {
    if (!env[key]) failures.push(`missing production environment variable: ${key}`);
  }
  if (env.DEMO_MODE === 'true') failures.push('DEMO_MODE must be false in production');
}
const checklist = path.join(root, 'docs/infra10/RELEASE-CHECKLIST.md');
if (!fs.existsSync(checklist)) failures.push('release checklist missing');
if (!fs.existsSync(path.join(root, 'supabase/migrations'))) failures.push('migration directory missing');
console.log(JSON.stringify({phase:'INFRA-10', gate:'pre-release', failures, status:failures.length?'FAIL':'PASS'}, null, 2));
process.exitCode = failures.length ? 1 : 0;
