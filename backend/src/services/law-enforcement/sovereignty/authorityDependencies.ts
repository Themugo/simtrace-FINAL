import type { ClientSession, Connection } from "mongoose";
import { createAuthorityModels } from "../../../models/authority/authorityModels.js";
import { createAuthorityRepositories } from "../../../repositories/authority/authorityRepositories.js";
import { createAuthorityServices } from "./authorityServices.js";
import { createAuthorityOperationalServices } from "./authorityOperationalServices.js";
import { createAuthorityEvidenceServices } from "./authorityEvidenceServices.js";
import type { CanonicalRecordResolver } from "./canonicalReference.js";

export function assertSessionBelongsToConnection(connection: Connection, session: ClientSession): void {
  if (connection.readyState !== 1) throw new Error("Authority connection is not ready.");
  if ((session as unknown as { client: unknown }).client !== connection.getClient()) {
    throw new Error("Database session belongs to a different MongoDB connection.");
  }
}

export async function withConnectionTransaction<T,>(
  connection: Connection,
  work: (session: ClientSession) => Promise<T>,
): Promise<T> {
  if (connection.readyState !== 1) throw new Error("Authority connection is not ready; transaction refused.");
  const session = await connection.startSession();
  try {
    let result!: T;
    await session.withTransaction(async () => {
      assertSessionBelongsToConnection(connection, session);
      result = await work(session);
    });
    return result;
  } finally {
    await session.endSession();
  }
}

/** Composition root. It accepts an already-connected authority connection and
 * never imports provider models, opens a connection, or enables operations. */
export function createAuthorityPersistence(connection: Connection) {
  if (connection.readyState !== 1) throw new Error("Authority persistence requires a connected authority database.");
  const models = createAuthorityModels(connection);
  const repositories = createAuthorityRepositories(models);
  const services = createAuthorityServices(repositories);
  return {
    connection,
    models,
    repositories,
    services,
    createOperationalServices: (canonicalResolver: CanonicalRecordResolver) => createAuthorityOperationalServices({ repositories, canonicalResolver, withTransaction: (work) => withConnectionTransaction(connection, work) }),
    createEvidenceServices: () => createAuthorityEvidenceServices({ repositories, withTransaction: (work) => withConnectionTransaction(connection, work) }),
    withTransaction: <T,>(work: (session: ClientSession) => Promise<T>) => withConnectionTransaction(connection, work),
  };
}
