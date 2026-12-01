import mongoose from "mongoose";
import { LocationRecord, LocationConsent, LocationAccessAudit } from "../src/models/location.model.js";
import { LostDeviceReport } from "../src/models/lostDeviceReport.model.js";

async function main() {
  const uri=process.env.MONGO_URI;
  if(!uri) throw new Error("MONGO_URI is required.");
  const configuredDays=Number(process.env.LOCATION_RETENTION_DAYS||30);
  const days=Number.isFinite(configuredDays)&&configuredDays>=1?Math.min(3650,configuredDays):30;
  const cutoff=new Date(Date.now()-days*86400000);
  const execute=process.argv.includes("--execute");
  await mongoose.connect(uri);
  try {
    const recoveryConsents=await LocationConsent.find({purpose:"lost_device_recovery"}).distinct("_id");
    const activeCases=await LostDeviceReport.find({active:true}).distinct("deviceId");
    const query={capturedAt:{$lt:cutoff},legalHold:{$ne:true},consentId:{$nin:recoveryConsents},deviceId:{$nin:activeCases}};
    const count=await LocationRecord.countDocuments(query);
    console.log(`${execute?"EXECUTE":"DRY RUN"}: ${count} eligible location records older than ${days} days; active recovery cases and legal holds are excluded.`);
    if(execute && count){
      const result=await LocationRecord.deleteMany(query);
      await LocationAccessAudit.create({action:"LOCATION_RETENTION_DELETE",outcome:"success",purpose:"retention_policy",metadata:{deletedCount:result.deletedCount,retentionDays:days,cutoff}});
      console.log(`Deleted ${result.deletedCount} records.`);
    }
  } finally { await mongoose.disconnect(); }
}
main().catch(error=>{console.error(error instanceof Error?error.message:"Retention job failed");process.exitCode=1;});
