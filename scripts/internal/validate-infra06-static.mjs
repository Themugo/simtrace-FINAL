import fs from 'node:fs';
import path from 'node:path';
const root=process.cwd();
const required=[
 'supabase/migrations/20260917010000_postgres_canonical.sql',
 'supabase/migrations/20260917020000_infra03_persistence_hardening.sql',
 'supabase/migrations/20260917030000_infra06_index_correction.sql',
 'scripts/infra06/staging-certify.mjs',
 'scripts/infra06/rls-isolation.sql',
 'scripts/infra06/rollback-release.sh',
 'docs/INFRA-06-STAGING-CERTIFICATION.md',
 'backend/render.yaml',
 'backend/railway.json'
];
const missing=required.filter(f=>!fs.existsSync(path.join(root,f)));
if(missing.length){console.error('Missing:\n'+missing.join('\n'));process.exit(1)}
const correction=fs.readFileSync(path.join(root,'supabase/migrations/20260917030000_infra06_index_correction.sql'),'utf8');
if(!correction.includes('started_at') || !correction.includes('created_at')) { console.error('Correction migration is incomplete'); process.exit(1); }
const railway=JSON.parse(fs.readFileSync(path.join(root,'backend/railway.json'),'utf8'));
if(railway.deploy?.healthcheckPath!=='/api/ready'){console.error('Railway healthcheck is not /api/ready');process.exit(1)}
const render=fs.readFileSync(path.join(root,'backend/render.yaml'),'utf8');
if(!render.includes('POSTGRES_URL') || !render.includes('REDIS_URL') || !render.includes('/api/ready')) {console.error('Render manifest is not canonical');process.exit(1)}
console.log('PASS: INFRA-06 static release controls present.');
console.log('LIVE CERTIFICATION: NOT RUN — requires real staging infrastructure.');
