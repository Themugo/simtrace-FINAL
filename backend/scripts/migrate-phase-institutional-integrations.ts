import "dotenv/config";
import mongoose from "mongoose";
import { InstitutionalPartner, InstitutionalMember, InstitutionalAgreement, InstitutionalScopeGrant, InstitutionalAuthorization, InstitutionalLegalAuthority, InstitutionalAccessRequest, InstitutionalComplianceCase, InstitutionalEvidence, TelecomProviderIntegration, InstitutionalAuditEvent } from "../src/models/institutional.model.js";

async function main() {
  const uri = process.env.MONGO_URI;
  if (!uri) throw new Error("MONGO_URI is required; migration makes no changes without an explicit database target");
  await mongoose.connect(uri, { serverSelectionTimeoutMS: 10000 });
  const models = [InstitutionalPartner, InstitutionalMember, InstitutionalAgreement, InstitutionalScopeGrant, InstitutionalAuthorization, InstitutionalLegalAuthority, InstitutionalAccessRequest, InstitutionalComplianceCase, InstitutionalEvidence, TelecomProviderIntegration, InstitutionalAuditEvent];
  for (const model of models) { await model.createCollection().catch((error: any) => { if (error?.codeName !== "NamespaceExists" && error?.code !== 48) throw error; }); await model.createIndexes(); console.log(`[institutional] indexes ready: ${model.modelName}`); }
  console.log("Institutional integration schema migration completed. No existing records were rewritten or deleted.");
  await mongoose.disconnect();
}
main().catch(async error => { console.error(error); await mongoose.disconnect().catch(() => undefined); process.exitCode = 1; });
