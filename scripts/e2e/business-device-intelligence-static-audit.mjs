import fs from "node:fs";
import path from "node:path";
const root = process.cwd();
const read = p => fs.readFileSync(path.join(root,p),"utf8");
const routes = read("backend/src/routes/business-inspection.routes.ts");
const models = read("backend/src/models/businessInspection.model.ts");
const registry = read("backend/src/routes/index.ts");
const ui = read("app/business/page.tsx");
const checks = [
 ["business API mounted",registry.includes('apiRouter.use("/business", businessInspectionRoutes)')],
 ["business routes authenticate and require persisted account",routes.includes("router.use(authenticate, requirePersistedAccount)")],
 ["organization scope is resolved from selected membership",routes.includes('x-simtrace-organization-id') && routes.includes('InstitutionalMember.findOne')],
 ["current verified organization required for inspections",routes.includes('verificationStatus === "verified"') && routes.includes('partner.status === "active"')],
 ["business inspections persist organization and creator",models.includes("organizationId:") && models.includes("createdBy:")],
 ["device identifier is hashed and masked",routes.includes("hashDeviceIdentifier(imei)") && routes.includes("maskDeviceIdentifier(imei)")],
 ["business verification only uses internal SIMTRACE device records",routes.includes('source: "simtrace_internal"') && routes.includes("Device.findById")],
 ["verification result differentiates unavailable/flagged/incomplete states",routes.includes('"reported_stolen"') && routes.includes('"incomplete"') && routes.includes('"restricted"')],
 ["usage ledger is organization scoped and idempotent",models.includes("idempotencyKey") && models.includes("organizationId:")],
 ["daily usage uses unique organization/day index",models.includes('dailyUsageSchema.index({ organizationId: 1, day: 1 }, { unique: true })')],
 ["inspection list filters by organization",routes.includes('BusinessInspection.find(filter)') && routes.includes("organizationId: partner._id")],
 ["reports are organization scoped",routes.includes('BusinessInspectionReport.findOne({ _id: oid(req.params.reportId), organizationId: partner._id })')],
 ["cases are organization scoped and closure requires resolution",routes.includes('BusinessInspectionCase.findOne({ _id: oid(req.params.caseId), organizationId: partner._id, inspectionId:{$in:visibleInspections} })') && routes.includes("A resolution reason is required")],
 ["notification outbox reused for flagged devices",routes.includes("enqueueNotification") && routes.includes("business.device_flagged")],
 ["dashboard uses persisted inspection data",routes.includes("BusinessInspection.countDocuments")],
 ["business UI creates inspections through business API",ui.includes('api.post("/api/business/inspections"')],
 ["business UI verifies, reports and manages cases",ui.includes("/verify") && ui.includes("/reports") && ui.includes("/cases/")],
 ["business UI shows operational daily cap without claiming subscription",ui.includes("dailyLimit") && ui.includes("dailyRemaining")],
 ["personal IMEI endpoint is not called by business UI",!ui.includes('api.imeiLookup(')],
 ["index migration exists",fs.existsSync(path.join(root,"backend/scripts/migrate-business-inspection.ts"))],
];
const failed=checks.filter(([,ok])=>!ok);
console.log(JSON.stringify({passed:checks.length-failed.length,failed:failed.length,checks:checks.map(([name,ok])=>({name,status:ok?"PASS":"FAIL"}))},null,2));
if(failed.length) process.exit(1);
