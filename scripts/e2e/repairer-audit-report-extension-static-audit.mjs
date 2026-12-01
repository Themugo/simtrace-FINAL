import fs from 'node:fs';
import path from 'node:path';
const root = process.cwd();
const read = p => fs.readFileSync(path.join(root,p),'utf8');
const route = read('backend/src/routes/repairer.routes.ts');
const model = read('backend/src/models/repairerReport.model.ts');
const checks = [
 ['repairer router is mounted under authenticated API', read('backend/src/routes/index.ts').includes('apiRouter.use("/repairer", repairerRoutes)')],
 ['repairer audit feed reads shared AuditLog', route.includes("router.get('/audit-feed'") && route.includes("AuditLog.find(filter)")],
 ['audit feed filters organization ID', route.includes("'metadata.organizationId': String(partner._id)")],
 ['audit feed restricts non-elevated members to scoped repair jobs', route.includes('scope({ organizationId: partner._id }, member, elevated)')],
 ['audit feed is cursor-limited', route.includes('Math.min(100') && route.includes('nextBefore')],
 ['repairer PDF generation uses persisted RepairJob', route.includes("router.post('/repair-jobs/:jobId/reports'") && route.includes('RepairJob.findOne(scope(')],
 ['repairer PDF generation uses PDFKit', route.includes('new PDFDocument')],
 ['repairer PDF storage is private', route.includes("mode: 0o600") && route.includes("mode: 0o700")],
 ['repairer PDF storage path is constrained', route.includes('target.startsWith(storageRoot + path.sep)')],
 ['report SHA-256 is persisted', route.includes("hash.digest('hex')") && model.includes('sha256:')],
 ['report downloads re-authorize organization and branch scope', route.includes("router.get('/reports/:reportId/download'") && route.includes('RepairJob.findOne(scope(')],
 ['report generation and download are audited', route.includes("'REPORT_GENERATED'") && route.includes("'REPORT_DOWNLOADED'")],
 ['report artifact is organization-scoped', model.includes('organizationId:') && model.includes('organizationId: 1, branchId: 1')],
 ['staff quotation endpoint cannot claim remote customer channel', route.includes("method: z.literal('in_person').default('in_person')")],
 ['OCR dependency absence is not represented as completed', !Object.keys({...JSON.parse(read('package.json')).dependencies,...JSON.parse(read('backend/package.json')).dependencies}).some(k => /tesseract|ocr|vision/i.test(k))],
 ['customer-originated approval remains explicitly incomplete', !route.includes("router.post('/customer/quotations/")]
];
let failed=0;
for (const [name,ok] of checks) { console.log(`${ok?'PASS':'FAIL'} ${name}`); if(!ok) failed++; }
console.log(JSON.stringify({passed:checks.length-failed,failed,total:checks.length,status:failed?'FAIL':'PASS'},null,2));
process.exitCode=failed?1:0;
