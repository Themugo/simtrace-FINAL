import mongoose from "mongoose";
import { connectDatabase } from "../src/config/database.js";
import { NotificationModel } from "../src/models/notification.model.js";
import { NotificationOutbox } from "../src/models/notificationOutbox.model.js";
import { NotificationPreference } from "../src/models/notificationPreference.model.js";
import { NotificationDelivery } from "../src/models/notificationDelivery.model.js";

async function main() {
  await connectDatabase();
  await Promise.all([NotificationModel.createIndexes(), NotificationOutbox.createIndexes(), NotificationPreference.createIndexes(), NotificationDelivery.createIndexes()]);
  console.log("Phase 9 notification indexes created/verified. No application records were deleted or rewritten.");
}
main().catch((error) => { console.error("Phase 9 migration failed:", error); process.exitCode = 1; }).finally(async () => { await mongoose.disconnect(); });
