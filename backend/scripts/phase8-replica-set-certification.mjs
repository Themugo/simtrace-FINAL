import mongoose from 'mongoose';
import { randomUUID } from 'node:crypto';

const uri = process.env.MONGO_URI;
if (!uri) throw new Error('MONGO_URI is required. Use a disposable Phase 8 replica-set database.');
if (!/replicaSet=rs0/.test(uri)) throw new Error('MONGO_URI must include replicaSet=rs0.');
if (/mongodb(?:\+srv)?:\/\/[^/]*@(?!127\.0\.0\.1|localhost)/i.test(uri) && process.env.PHASE8_ALLOW_REMOTE_DB !== 'true') {
  throw new Error('Refusing an unapproved remote database URI. Set PHASE8_ALLOW_REMOTE_DB=true only for an explicitly approved staging target.');
}

const collectionName = `phase8_cert_${process.pid}_${randomUUID().replaceAll('-', '')}`;
let connected = false;
const results = [];
try {
  await mongoose.connect(uri, { serverSelectionTimeoutMS: 8000, retryWrites: true });
  connected = true;
  const db = mongoose.connection.db;
  const hello = await db.admin().command({ hello: 1 });
  if (hello.setName !== 'rs0' || !hello.isWritablePrimary) throw new Error(`Expected writable rs0 primary; got ${JSON.stringify({ setName: hello.setName, isWritablePrimary: hello.isWritablePrimary })}`);
  results.push({ check: 'replica-set-primary', passed: true, setName: hello.setName, primary: hello.primary });
  const members = Array.isArray(hello.hosts) ? hello.hosts.length : 0;
  results.push({ check: 'topology', passed: true, votingOrAdvertisedMembers: members, highAvailabilityCertified: members >= 3, note: members >= 3 ? 'Member count observed; failover still requires separate exercise.' : 'Single-node replica set proves transaction capability only, not HA.' });

  await db.createCollection(collectionName);
  const collection = db.collection(collectionName);
  const rollbackId = randomUUID();
  const rollbackSession = await mongoose.startSession();
  try {
    try {
      await rollbackSession.withTransaction(async () => {
        await collection.insertOne({ _id: rollbackId, kind: 'rollback-probe' }, { session: rollbackSession });
        throw new Error('PHASE8_INTENTIONAL_ROLLBACK');
      }, { writeConcern: { w: 'majority' }, readConcern: { level: 'snapshot' }, readPreference: 'primary' });
    } catch (error) {
      if (error?.message !== 'PHASE8_INTENTIONAL_ROLLBACK') throw error;
    }
  } finally { await rollbackSession.endSession(); }
  const rolledBack = await collection.countDocuments({ _id: rollbackId }, { readConcern: { level: 'majority' } });
  if (rolledBack !== 0) throw new Error('Transaction rollback probe left a partial write.');
  results.push({ check: 'transaction-rollback', passed: true, partialWriteCount: rolledBack });

  const commitId = randomUUID();
  const commitSession = await mongoose.startSession();
  try {
    await commitSession.withTransaction(async () => {
      await collection.insertOne({ _id: commitId, kind: 'majority-commit-probe', at: new Date() }, { session: commitSession });
    }, { writeConcern: { w: 'majority' }, readConcern: { level: 'snapshot' }, readPreference: 'primary' });
  } finally { await commitSession.endSession(); }
  const committed = await collection.countDocuments({ _id: commitId }, { readConcern: { level: 'majority' } });
  if (committed !== 1) throw new Error('Majority-acknowledged transaction was not readable.');
  results.push({ check: 'majority-commit-and-read', passed: true, committedCount: committed });
  await db.dropCollection(collectionName);
  results.push({ check: 'temporary-fixture-cleanup', passed: true });
  console.log(JSON.stringify({ status: 'PASS', database: db.databaseName, replicaSet: hello.setName, results }, null, 2));
} catch (error) {
  if (connected) await mongoose.connection.db?.dropCollection(collectionName).catch(() => {});
  console.error(JSON.stringify({ status: 'FAIL', error: error instanceof Error ? error.message : String(error), results }, null, 2));
  process.exitCode = 1;
} finally {
  if (connected) await mongoose.disconnect();
}
