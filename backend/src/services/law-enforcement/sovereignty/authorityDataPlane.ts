import mongoose, { type Connection } from "mongoose";

/**
 * Authority-owned institutional data connection.
 *
 * This connection is intentionally separate from mongoose.connection.
 * It is not connected automatically: the authority deployment must provision
 * its own URI and explicitly call connectAuthorityDataPlane().
 *
 * Existing law-enforcement models are NOT silently rebound here. Their current
 * model modules still register on the default Mongoose connection; operational
 * use remains blocked until the repository migration is completed and tested.
 */
let authorityConnection: Connection | undefined;

export interface AuthorityDataPlaneConfig {
  mongoUri: string;
  expectedDatabaseName: string;
  tlsRequired: boolean;
  requireReplicaSet?: boolean;
}

export function validateAuthorityDataPlaneConfig(
  input: Partial<AuthorityDataPlaneConfig>,
): AuthorityDataPlaneConfig {
  if (!input.mongoUri || !/^mongodb(?:\+srv)?:\/\//i.test(input.mongoUri)) {
    throw new Error("AUTHORITY_MONGO_URI must be a valid MongoDB URI.");
  }
  if (!input.expectedDatabaseName || !/^[A-Za-z0-9_-]{2,100}$/.test(input.expectedDatabaseName)) {
    throw new Error("AUTHORITY_MONGO_DATABASE_NAME must be explicitly configured.");
  }
  if (input.tlsRequired !== true) {
    throw new Error("Authority data-plane connections must require TLS.");
  }
  const parsed = new URL(input.mongoUri);
  if (parsed.searchParams.get("tls") === "false" || parsed.searchParams.get("ssl") === "false") {
    throw new Error("Authority MongoDB URI explicitly disables TLS.");
  }
  if (parsed.searchParams.get("authSource") === "admin" && !parsed.username) {
    throw new Error("Authority MongoDB credentials must be independently provisioned.");
  }
  return input as AuthorityDataPlaneConfig;
}

export async function connectAuthorityDataPlane(
  config: AuthorityDataPlaneConfig,
): Promise<Connection> {
  const validated = validateAuthorityDataPlaneConfig(config);
  if (authorityConnection?.readyState === 1) {
    throw new Error("Authority data-plane connection is already established.");
  }
  const connection = mongoose.createConnection(validated.mongoUri, {
    serverSelectionTimeoutMS: 5000,
    socketTimeoutMS: 45000,
    retryWrites: true,
    w: "majority",
    tls: true,
    appName: "simtrace-authority-data-plane",
    autoIndex: false,
  });
  await connection.asPromise();
  const hello = await connection.db!.admin().command({ hello: 1 });
  if (config.requireReplicaSet !== false && !hello.setName) {
    await connection.close();
    throw new Error("Authority MongoDB must be a replica set to support transactional workflows.");
  }
  const actualName = connection.name;
  if (actualName !== validated.expectedDatabaseName) {
    await connection.close();
    throw new Error("Connected database name does not match AUTHORITY_MONGO_DATABASE_NAME.");
  }
  authorityConnection = connection;
  return connection;
}

export async function assertAuthorityDataPlaneHealthy(): Promise<{ databaseName: string; replicaSet: boolean; readyState: number }> {
  const connection = getAuthorityDataPlaneConnection();
  const hello = await connection.db!.admin().command({ hello: 1 });
  if (connection.readyState !== 1 || !hello.ok) throw new Error("Authority database health check failed.");
  return { databaseName: connection.name, replicaSet: Boolean(hello.setName), readyState: connection.readyState };
}

export async function withAuthorityTransaction<T>(work: (session: import("mongoose").ClientSession) => Promise<T>): Promise<T> {
  const connection = getAuthorityDataPlaneConnection();
  const session = await connection.startSession();
  try {
    let result!: T;
    await session.withTransaction(async () => { result = await work(session); });
    return result;
  } finally {
    await session.endSession();
  }
}

export function assertAuthoritySession(session: import("mongoose").ClientSession): void {
  const connection = getAuthorityDataPlaneConnection();
  // `client` is present at runtime on the driver ClientSession but not in its public typings.
  if ((session as unknown as { client: unknown }).client !== connection.getClient()) throw new Error("Transaction session does not belong to the authority connection.");
}

export function getAuthorityDataPlaneConnection(): Connection {
  if (!authorityConnection || authorityConnection.readyState !== 1) {
    throw new Error("Authority data plane is not connected.");
  }
  return authorityConnection;
}

export async function closeAuthorityDataPlane(): Promise<void> {
  if (authorityConnection) {
    await authorityConnection.close();
    authorityConnection = undefined;
  }
}

export function authorityDataPlaneStatus(): {
  configured: boolean;
  connected: boolean;
  operationallyBound: false;
} {
  return {
    configured: Boolean(process.env.AUTHORITY_MONGO_URI),
    connected: authorityConnection?.readyState === 1,
    operationallyBound: false,
  };
}
