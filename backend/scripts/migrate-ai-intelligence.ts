import { connectDatabase } from "../src/config/database.js";
import { AIExecutionModel } from "../src/models/aiExecution.model.js";
import { AIExecutionReviewModel } from "../src/models/aiExecutionReview.model.js";
import { logger } from "../src/config/logger.js";

async function main() {
  await connectDatabase();
  await AIExecutionModel.createCollection().catch((error: any) => { if (error?.codeName !== "NamespaceExists") throw error; });
  await AIExecutionReviewModel.createCollection().catch((error: any) => { if (error?.codeName !== "NamespaceExists") throw error; });
  await AIExecutionModel.syncIndexes();
  await AIExecutionReviewModel.syncIndexes();
  logger.info("AI intelligence collections and indexes are ready.");
  process.exit(0);
}

main().catch((error) => { logger.error(`AI intelligence migration failed: ${error instanceof Error ? error.message : String(error)}`); process.exit(1); });
