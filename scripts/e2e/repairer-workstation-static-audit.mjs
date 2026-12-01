import fs from 'node:fs';
import path from 'node:path';
const root = process.cwd();
const checks = [];
function check(label, file, patterns) {
  const target = path.join(root, file);
  const source = fs.existsSync(target) ? fs.readFileSync(target, 'utf8') : '';
  for (const [name, pattern] of patterns) checks.push({ label: `${label}: ${name}`, pass: pattern.test(source) });
}
check('Repairer UI', 'app/repairer/page.tsx', [
  ['grouped navigation', /navGroups[\s\S]*WORKSPACE[\s\S]*REPAIR OPERATIONS[\s\S]*CUSTOMER & STOCK/],
  ['browser back and forward controls', /history\.back\(\)[\s\S]*history\.forward\(\)/],
  ['repair detail deep links support browser history', /repairJob\(jobId, headers\)[\s\S]*navigate\(target\)/],
  ['popstate route synchronization', /addEventListener\('popstate'/],
  ['login redirect for anonymous users', /\/login\?next=/],
  ['logout uses shared auth', /const logoutNow = \(\) => \{ logout\(\)/],
  ['repair centre registration', /createInstitutionalPartner[\s\S]*category: 'repair_center'/],
  ['consent required before intake', /!intake\.consent/],
  ['device intake API integration', /createRepairJob/],
  ['reuses business device-intelligence workflow', /api\.post\('\/api\/business\/inspections'/],
  ['device verification is linked to repair record', /attachRepairDeviceCheck/],
  ['diagnosis API integration', /saveRepairDiagnosis/],
  ['quotation API integration', /createRepairQuotation/],
  ['status transition API integration', /transitionRepairJob/],
  ['role-aware staff service is surfaced', /StaffPanel/],
  ['no fabricated inventory feature', /not yet expose a repair-centre parts catalogue/],
  ['no false provider delivery claims', /does not claim delivery without provider receipts/],
  ['responsive design stylesheet', /repairer\.css/],
]);
check('Repairer backend', 'backend/src/routes/repairer.routes.ts', [
  ['authenticated persisted account middleware', /router\.use\(authenticate, requirePersistedAccount\)/],
  ['repair-centre organization type guard', /partner\.category !== 'repair_center'/],
  ['organization and branch scope', /function scope\([\s\S]*branchId = \{ \$in:/],
  ['verified organization required', /verificationStatus === 'verified'/],
  ['persisted repair job creation', /RepairJob\.create/],
  ['serial identifiers are masked and hashed before persistence', /serialNumberMasked[\s\S]*serialNumberHash/],
  ['repairer branch listing is scoped to assigned memberships', /router\.get\('\/branches'[\s\S]*member\?\.branchIds/],
  ['repairer branch creation has permission gate', /router\.post\('\/branches'[\s\S]*repair\.branch\.manage/],
  ['IMEI format validation', /isValidDeviceIdentifier|14,17/],
  ['customer consent persisted', /consents: input\.consents\.map/],
  ['state transition allowlist', /const transitions:/],
  ['collection confirmation gate', /collectionConfirmed/],
  ['diagnosis persisted', /job\.diagnosis =/],
  ['quotation approval gate', /quotation-decision/],
  ['device verification linkage route', /repair-jobs\/:jobId\/device-check/],
  ['audit logging', /REPAIRER_\$\{action\}/],
  ['existing notification outbox reused', /enqueueNotification/],
]);
check('Repairer data model', 'backend/src/models/repairJob.model.ts', [
  ['organization ownership', /organizationId: \{ type: Schema\.Types\.ObjectId/],
  ['branch ownership', /branchId: \{ type: Schema\.Types\.ObjectId/],
  ['repair lifecycle enum', /ready_for_collection[\s\S]*collected/],
  ['versioned quotations', /version: \{ type: Number/],
  ['custody history', /custody:/],
  ['consent records', /consents:/],
  ['query indexes', /repairJobSchema\.index/],
]);
check('Backend route mounting', 'backend/src/routes/index.ts', [['repairer API router mounted', /apiRouter\.use\(\"\/repairer\", repairerRoutes\)/]]);
check('Integration', 'src/App.tsx', [
  ['repairer route registered', /cleanPath === '\/repairer' \|\| cleanPath\.startsWith\('\/repairer\/'\)/],
  ['repairer chrome suppresses public navigation', /path === '\/repairer' \|\| path\.startsWith\('\/repairer\/'\)/],
  ['custom navigation event synchronization', /addEventListener\('simtrace:navigate'/],
]);
check('Institutional onboarding', 'backend/src/models/institutional.model.ts', [['repair centre category', /repair_center/]]);
check('Institutional staff permissions', 'backend/src/routes/institutional.routes.ts', [
  ['repair permissions assignable', /repair\.jobs\.read[\s\S]*repair\.jobs\.quote/],
  ['branch membership assignable', /branchIds: z\.array/],
]);
const passed = checks.filter(c => c.pass).length;
const failed = checks.filter(c => !c.pass);
console.log(`Repairer workstation static audit: ${passed}/${checks.length} passed`);
for (const item of failed) console.error(`FAIL ${item.label}`);
if (failed.length) process.exitCode = 1;
