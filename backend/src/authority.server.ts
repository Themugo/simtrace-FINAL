import { connectAuthorityDataPlane, closeAuthorityDataPlane } from "./services/law-enforcement/sovereignty/authorityDataPlane.js";
import { createAuthorityPersistence } from "./services/law-enforcement/sovereignty/authorityDependencies.js";

/**
 * Authority entry point validates the authority-bound schema/repository graph,
 * then deliberately refuses to listen until the remaining service, KMS,
 * storage, authentication, worker and operational release gates are certified.
 */
async function bootstrapAuthority() {
  const mongoUri = process.env.AUTHORITY_MONGO_URI;
  const databaseName = process.env.AUTHORITY_MONGO_DATABASE_NAME;
  if (!mongoUri || !databaseName) throw new Error("Authority MongoDB configuration is required.");
  if (process.env.AUTHORITY_DATA_PLANE_READY !== "true") throw new Error("AUTHORITY_DATA_PLANE_READY must remain false until authority cutover certification.");
  const connection = await connectAuthorityDataPlane({ mongoUri, expectedDatabaseName: databaseName, tlsRequired: true });
  try {
    const persistence = createAuthorityPersistence(connection);
    if (Object.keys(persistence.models).length !== 12 || Object.keys(persistence.repositories).length !== 12 || Object.keys(persistence.services).length !== 3) {
      throw new Error("Authority persistence registry is incomplete.");
    }
  } finally {
    await closeAuthorityDataPlane();
  }
  throw new Error("Authority runtime startup remains blocked: institutional services, shared evidence/audit/notification models, KMS, storage, authentication and workers are not yet cut over and certified.");
}
bootstrapAuthority().catch((error) => { process.stderr.write(`Authority startup blocked: ${error instanceof Error ? error.message : "unknown error"}\n`); process.exitCode = 1; });
