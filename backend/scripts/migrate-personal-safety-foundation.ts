import "dotenv/config";
import mongoose from "mongoose";
import { PersonalPreferences, PersonalSafetyIncident } from "../src/models/personalSafety.model.js";

const uri=process.env.MONGODB_URI||process.env.MONGO_URI;
if(!uri) throw new Error("MONGODB_URI or MONGO_URI is required");
await mongoose.connect(uri);
try {
  await PersonalPreferences.createIndexes();
  await PersonalSafetyIncident.createIndexes();
  console.log(JSON.stringify({status:"PASS",indexes:{preferences:await PersonalPreferences.collection.indexes(),incidents:await PersonalSafetyIncident.collection.indexes()}},null,2));
} finally { await mongoose.disconnect(); }
