#!/usr/bin/env node
import fs from 'node:fs';
import path from 'node:path';
const root = process.cwd();
const required = [
 'backend/src/resilience/retry.ts','backend/src/resilience/idempotency.ts','backend/src/resilience/dependency.ts',
 'backend/src/workers/bullmq.ts','supabase/migrations/20260917040000_infra08_resilience.sql',
 'scripts/infra08/backup-postgres.sh','scripts/infra08/restore-postgres.sh','scripts/infra08/recovery-drill.mjs'
];
const missing = required.filter(f => !fs.existsSync(path.join(root,f)));
if (missing.length) { console.error(`INFRA-08 validation FAILED\nMissing:\n${missing.join('\n')}`); process.exit(1); }
const tsFiles=[]; function walk(d){for(const e of fs.readdirSync(d,{withFileTypes:true})){if(e.name==='node_modules'||e.name==='legacy')continue;const p=path.join(d,e.name);if(e.isDirectory())walk(p);else if(p.endsWith('.ts'))tsFiles.push(p)}}
walk(path.join(root,'backend/src'));
const bad=[]; for(const f of tsFiles){const s=fs.readFileSync(f,'utf8'); if(/from ['"].*mongoose|require\(['"]mongoose/.test(s))bad.push(`${f}: mongoose runtime import`);}
if(bad.length){console.error('INFRA-08 validation FAILED\n'+bad.join('\n'));process.exit(1)}
console.log(`INFRA-08 static validation PASS — ${tsFiles.length} TypeScript files scanned`);
