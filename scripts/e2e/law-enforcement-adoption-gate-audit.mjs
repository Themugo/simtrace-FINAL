import fs from 'node:fs';
import path from 'node:path';

const root = process.cwd();
const read = (p) => fs.readFileSync(path.join(root, p), 'utf8');
const checks = [];
const check = (name, condition) => checks.push({ name, passed: Boolean(condition) });

const registry = read('backend/src/routes/index.ts');
const route = read('backend/src/routes/law-enforcement.routes.ts');
const portal = read('app/law-enforcement/page.tsx');
const dashboard = read('app/police/dashboard/page.tsx');
const cases = read('app/law-enforcement/cases/page.tsx');
const legacyPoliceFiles = [
  'backend/routes/lawEnforcement.ts',
  'backend/routes/law-enforcement-cases.ts',
  'backend/routes/lawEnforcementDashboard.ts',
  'backend/routes/policeHierarchy.ts',
  'backend/routes/policeIntegration.ts',
];

check('Provider registry excludes operational law-enforcement routes; authority shell returns fail-closed status', !registry.includes('law-enforcement.routes.js') && fs.readFileSync(path.join(root, 'backend/src/routes/authority.routes.ts'), 'utf8').includes('Authority model/repository cutover and authority infrastructure validation are incomplete'));
check('New router defaults to AWAITING_GOVERNMENT_ADOPTION', route.includes('AWAITING_GOVERNMENT_ADOPTION'));
check('Status explicitly disables operational access', route.includes('operationalAccessEnabled: false'));
check('Station self-registration remains disabled', route.includes('stationSelfRegistrationEnabled: false'));
check('Officer self-enrolment remains disabled', route.includes('officerSelfEnrolmentEnabled: false'));
check('Personal-data disclosure remains disabled', route.includes('personalDataDisclosureEnabled: false'));
check('Live location requests remain disabled', route.includes('liveLocationRequestsEnabled: false'));
check('Unknown operational endpoints fail closed with 503', route.includes('router.use') && route.includes('res.status(503)'));
check('Legacy police route files are not imported into active registry', legacyPoliceFiles.every((file) => !registry.includes(path.basename(file))));
check('Law-enforcement portal no longer calls partner bulk IMEI endpoint', !portal.includes('/api/partner/imei/bulk'));
check('Police dashboard no longer calls unmounted dashboard endpoints', !dashboard.includes('/api/police/dashboard/stats') && !dashboard.includes('/api/police/reports/recent'));
check('Police dashboard no longer displays hardcoded station identity', !dashboard.includes('Nairobi Central'));
check('Case screen no longer calls legacy generic case endpoint', !cases.includes('/api/law-enforcement-cases'));

for (const item of checks) console.log(`${item.passed ? 'PASS' : 'FAIL'} ${item.name}`);
console.log(`\n${checks.filter((x) => x.passed).length}/${checks.length} adoption-gate checks passed`);
if (checks.some((x) => !x.passed)) process.exit(1);
