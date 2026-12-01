import fs from 'node:fs';
import path from 'node:path';

const root=process.cwd(); const backend=path.join(root,'backend','src');
const forbidden=[/mongoose/i,/express-mongo-sanitize/i,/jsonwebtoken/i,/MONGO_URI/];
const files=[];
function walk(d){for(const e of fs.readdirSync(d,{withFileTypes:true})){const p=path.join(d,e.name);if(e.isDirectory())walk(p);else if(e.name.endsWith('.ts'))files.push(p);}}
walk(backend);
const hits=[];for(const f of files){const s=fs.readFileSync(f,'utf8');for(const r of forbidden){if(r.test(s))hits.push(`${path.relative(root,f)}: ${r}`);}}
const pkg=JSON.parse(fs.readFileSync(path.join(root,'backend','package.json'),'utf8'));
for(const dep of ['mongoose','express-mongo-sanitize','jsonwebtoken','bcryptjs']) if(pkg.dependencies?.[dep]) hits.push(`backend/package.json still depends on ${dep}`);
const sql=fs.readFileSync(path.join(root,'supabase/migrations/20260917010000_postgres_canonical.sql'),'utf8');
const required=['organizations','users','roles','permissions','organization_memberships','cases','evidence','evidence_versions','evidence_custody_events','devices','sims','telecom_operators','telecom_records','locations','alerts','alert_reviews','audit_events','investigations','reports','subscription_plans','subscriptions','license_entitlements','intelligence_entities','entity_relationships','intelligence_events','risk_assessments','anomalies','recommendations','ai_model_logs'];
const missing=required.filter(t=>!new RegExp(`create table if not exists ${t}\\b`,'i').test(sql));
if(missing.length) console.error('Missing canonical tables:',missing.join(', '));
if(hits.length){console.error('Postgres cutover validation FAILED');console.error(hits.join('\n'));process.exit(1);}
if(missing.length){process.exit(1);}
console.log(`Postgres cutover static validation PASSED: ${files.length} backend TypeScript files; no canonical Mongoose/JWT/Mongo runtime references.`);
