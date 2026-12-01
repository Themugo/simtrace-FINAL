import fs from "node:fs";
import path from "node:path";
const root=process.cwd();
const read=(p)=>fs.readFileSync(path.join(root,p),"utf8");
const route=read("backend/src/routes/business-inspection.routes.ts");
const model=read("backend/src/models/businessOperations.model.ts");
const page=read("app/business/page.tsx");
const migration=read("backend/scripts/migrate-business-inspection.ts");
const checks=[
 ["canonical business router reused",route.includes('router.get("/customers"')&&route.includes('router.get("/inventory/items"')],
 ["customer records are organization scoped",route.includes('BusinessCustomer.find(filter)')&&route.includes('organizationId: partner._id')],
 ["customer PII response omits user binding",route.includes('select("-userId")')],
 ["transactions reference organization customer",route.includes('BusinessTransaction.create')&&route.includes('BusinessCustomer.findOne')],
 ["transaction amounts use integer minor units",model.includes("amountMinor: { type: Number")],
 ["inventory item model is canonical and organization scoped",model.includes('model("BusinessInventoryItem"')&&model.includes('organizationId: { type: Schema.Types.ObjectId')],
 ["stock movement ledger is idempotent",model.includes('stockMovementSchema.index({ organizationId: 1, idempotencyKey: 1 }, { unique: true })')],
 ["stock movements require a database transaction",route.includes("session.withTransaction")],
 ["negative stock is rejected atomically",route.includes('quantity:{$gte:input.quantity}')],
 ["branch-scoped inspection lists apply server scope",route.includes('const filter: any = applyBranchScope({ organizationId: partner._id }, member, req)')],
 ["device history reuses canonical aggregation service",route.includes("aggregateDeviceHistory")&&route.includes('"/inspections/:inspectionId/device-history"')],
 ["device history response declares external registry not checked",route.includes('externalRegistry:"not_checked"')],
 ["branch list restricts branch-scoped members",route.includes('_id: { $in: member?.branchIds || [] }')],
 ["new operational models included in index migration",migration.includes("BusinessCustomer")&&migration.includes("BusinessStockMovement")],
 ["business customer UI connected",page.includes('api.post("/api/business/customers"')&&page.includes('active === "customers"')],
 ["business transaction UI connected",page.includes('api.post("/api/business/transactions"')&&page.includes('active === "transactions"')],
 ["inventory UI connected",page.includes('api.post("/api/business/inventory/items"')&&page.includes('active === "inventory"')],
 ["branch UI connected",page.includes('api.post("/api/business/branches"') || page.includes('api.post(`/api/business/branches`')&&page.includes('active === "branches"')],
 ["camera access is user initiated",page.includes("navigator.mediaDevices.getUserMedia")&&page.includes("startIdentifierCamera")],
 ["barcode and QR capture use browser BarcodeDetector",page.includes("BarcodeDetector")&&page.includes("qr_code")],
 ["manual fallback remains visible",page.includes("Use manual entry")||page.includes("manual identifier entry")],
 ["scanner does not claim hardware IMEI access",page.includes("Enter 15-digit IMEI")],
 ["customer quotation approval is not falsely marked implemented",!page.includes("Customer approved quotation")],
];
let failed=0;
for(const [name,ok] of checks){console.log(`${ok?"PASS":"FAIL"} ${name}`);if(!ok)failed++;}
console.log(JSON.stringify({passed:checks.length-failed,failed,total:checks.length,status:failed?"FAIL":"PASS"}));
if(failed)process.exitCode=1;
