import fs from 'node:fs';
import path from 'node:path';

const root = process.cwd();
const checks = [];
const read = p => fs.readFileSync(path.join(root,p),'utf8');
const exists = p => fs.existsSync(path.join(root,p));
function check(name, ok, detail){checks.push({name,status:ok?'PASS':'FAIL',detail});}

check('U-03 migration exists', exists('supabase/migrations/20260919010000_u03_central_intelligence_core.sql'), 'Canonical PostgreSQL U-03 schema extension');
check('Provenance model', /create table if not exists intelligence_provenance/i.test(read('supabase/migrations/20260919010000_u03_central_intelligence_core.sql')), 'Explicit provenance persistence is required');
check('Reference model', /create table if not exists intelligence_references/i.test(read('supabase/migrations/20260919010000_u03_central_intelligence_core.sql')), 'Evidence/source references are persisted');
check('Correlation entity classes', /ACCOUNT.*DEVICE_DNA.*INCIDENT.*ALERT.*EVIDENCE/.test(read('backend/src/repositories/domains/intelligence.repository.ts')), 'Correlation spans account, Device DNA, incident, alert and evidence domains');
check('Truth states', ['OBSERVED','REPORTED','VERIFIED','DERIVED','INFERRED','DISPUTED','EXPIRED'].every(x=>read('supabase/migrations/20260919010000_u03_central_intelligence_core.sql').includes(`'${x}'`)), 'All required truth states are constrained');
check('Temporal validity', /valid_from timestamptz/.test(read('supabase/migrations/20260919010000_u03_central_intelligence_core.sql')), 'Temporal validity exists on core intelligence records');
check('Tenant isolation', /public\.is_org_member\(organization_id\)/.test(read('supabase/migrations/20260919010000_u03_central_intelligence_core.sql')), 'U-03 tables use organization RLS');
check('Authorization policy', exists('backend/src/security/intelligence-policy.ts'), 'Purpose/sensitivity/authorization policy exists');
check('Authorization middleware', exists('backend/src/middleware/intelligence.middleware.ts'), 'API requests cross the intelligence access boundary');
check('Canonical repository', /intelligence_provenance|intelligence_references/.test(read('backend/src/repositories/domains/intelligence.repository.ts')), 'PostgreSQL repository owns U-03 persistence');
check('Backend API', /router\.get\('\/entity\/:id'/.test(read('backend/src/routes/intelligence.routes.ts')), 'Canonical intelligence entity API exists');
check('Frontend API-backed', /api\.intelligence(Graph|Search|Entity)/.test(read('app/intelligence/graph/page.tsx')), 'Graph UI consumes canonical API');
check('No sample graph data', !/sampleNodes|Samsung Galaxy S24 Ultra|Safaricom SIM \+254700/.test(read('app/intelligence/graph/page.tsx')), 'Graph page contains no fabricated intelligence dataset');
check('U-03 tests', exists('__tests__/u03Intelligence.test.ts'), 'Authorization/truth-state contract tests exist');
const failures=checks.filter(x=>x.status==='FAIL');
console.log(JSON.stringify({phase:'U-03',checks,failures,status:failures.length?'FAIL':'PASS'},null,2));
process.exit(failures.length?1:0);
