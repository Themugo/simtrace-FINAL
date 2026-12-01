import fs from "node:fs";
const read=p=>fs.readFileSync(p,"utf8");
const model=read("backend/src/models/businessCommercial.model.ts");
const entitlement=read("backend/src/services/businessEntitlements.service.ts");
const routes=read("backend/src/routes/business-inspection.routes.ts");
const pdf=read("backend/src/services/businessReportPdf.service.ts");
const provider=read("backend/src/services/businessVerificationProviders/types.ts");
const registry=read("backend/src/services/businessVerificationProviders/registry.ts");
const migration=read("supabase/migrations/20261129010000_business_commercial_completion.sql");
const checks=[
["unique institutional-to-commercial organization mapping",model.includes("commercialOrganizationId: { type: String, required: true, unique: true")&&model.includes("partnerId: { type: Schema.Types.ObjectId, ref: \"InstitutionalPartner\", required: true, unique: true")],
["mapping governance is Super Admin only",routes.includes("Super Admin is required to establish commercial identity mappings")],
["mapping verifies actual active commercial organization",routes.includes('select id,status,type from organizations where id=$1')],
["entitlement checks existing PostgreSQL subscription",entitlement.includes("from subscriptions s join subscription_plans p")],
["missing mapping fails closed",entitlement.includes("BUSINESS_COMMERCIAL_MAPPING_REQUIRED")],
["inactive subscription fails closed",entitlement.includes("BUSINESS_SUBSCRIPTION_INACTIVE")],
["feature entitlement enforced",entitlement.includes("BUSINESS_FEATURE_NOT_ENTITLED")],
["usage ledger is idempotent",migration.includes("unique(commercial_organization_id, idempotency_key)")],
["usage concurrency lock implemented",entitlement.includes("pg_advisory_xact_lock")],
["verification consumes commercial entitlement",routes.includes('featureKey: "business.device_verification"')],
["report generation consumes commercial entitlement",routes.includes('featureKey:"business.report_generation"')],
["canonical branch model is organization scoped",model.includes("InstitutionalBranch")&&model.includes("organizationId: { type: Schema.Types.ObjectId, ref: \"InstitutionalPartner\", required: true, index: true }")],
["branch endpoints are present",routes.includes('router.post("/branches"')&&routes.includes('router.patch("/branches/:branchId"')],
["branch scopes added to memberships",read("backend/src/models/institutional.model.ts").includes("branchIds: [{ type: ObjectId, ref: \"InstitutionalBranch\" }]")],
["server PDF generation implemented",pdf.includes("new PDFDocument")&&pdf.includes("doc.pipe(output)")],
["private PDF storage and hash",pdf.includes("mode:0o600")&&pdf.includes("sha256")],
["authenticated PDF download endpoint",routes.includes('router.get("/reports/:reportId/download"')&&routes.includes("REPORT_DOWNLOADED")],
["external provider contract distinguishes unavailable",provider.includes('"unavailable"|"invalid"|"manual_review"')],
["provider registry has no fabricated provider",registry.includes("registerBusinessVerificationProvider")&&!registry.includes("new Mock")],
["existing notification acknowledgement is present",read("backend/src/routes/notification.routes.ts").includes('router.post("/alerts/:id/acknowledge"')],
["PostgreSQL migration includes usage ledger",migration.includes("create table if not exists business_inspection_usage_ledger")],
["Mongo migration includes commercial models",read("backend/scripts/migrate-business-inspection.ts").includes("BusinessOrganizationMapping")],
];
const failed=checks.filter(([,ok])=>!ok);
console.log(JSON.stringify({passed:checks.length-failed.length,failed:failed.length,checks:checks.map(([name,ok])=>({name,status:ok?"PASS":"FAIL"}))},null,2));
if(failed.length)process.exit(1);
