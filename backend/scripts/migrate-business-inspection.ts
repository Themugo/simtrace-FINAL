import "dotenv/config";
import mongoose from "mongoose";
import {
  BusinessInspection, BusinessInspectionUsage, BusinessInspectionCase,
  BusinessInspectionReport, BusinessInspectionDailyUsage,
} from "../src/models/businessInspection.model.js";
import { BusinessOrganizationMapping, InstitutionalBranch, BusinessVerificationProvider, BusinessReportArtifact } from "../src/models/businessCommercial.model.js";
import { RepairJob } from "../src/models/repairJob.model.js";
import { RepairerReportArtifact } from "../src/models/repairerReport.model.js";
import { BusinessCustomer, BusinessTransaction, BusinessQuotation, BusinessInventoryItem, BusinessStockMovement } from "../src/models/businessOperations.model.js";
import { BusinessSupplier, BusinessPurchaseOrder, BusinessStockTransfer } from "../src/models/businessProcurement.model.js";

async function main() {
  const uri = process.env.MONGO_URI || process.env.MONGODB_URI;
  if (!uri) throw new Error("MONGO_URI or MONGODB_URI is required");
  await mongoose.connect(uri, { serverSelectionTimeoutMS: 10000 });
  try {
    const models = [BusinessInspection, BusinessInspectionUsage, BusinessInspectionCase, BusinessInspectionReport, BusinessInspectionDailyUsage, BusinessOrganizationMapping, InstitutionalBranch, BusinessVerificationProvider, BusinessReportArtifact, RepairJob, RepairerReportArtifact, BusinessCustomer, BusinessTransaction, BusinessQuotation, BusinessInventoryItem, BusinessStockMovement, BusinessSupplier, BusinessPurchaseOrder, BusinessStockTransfer];
    for (const model of models) {
      await model.createCollection().catch((error: any) => { if (error?.codeName !== "NamespaceExists" && error?.code !== 48) throw error; });
      await model.createIndexes();
      console.log(`[business-inspection] indexes ready: ${model.collection.collectionName}`);
    }
  } finally {
    await mongoose.disconnect();
  }
}
main().catch(error => { console.error(error); process.exitCode = 1; });
