import mongoose from "mongoose";
const uri = process.env.MONGO_URI || process.env.DATABASE_URL;
if (!uri) throw new Error("Set MONGO_URI to the disposable Phase 7 replica-set database.");
if (!/replicaSet=/.test(uri)) throw new Error("MONGO_URI must explicitly include replicaSet=rs0 (standalone MongoDB is not accepted).");
await mongoose.connect(uri, { serverSelectionTimeoutMS: 5000 });
try {
  const hello = await mongoose.connection.db.admin().command({ hello: 1 });
  if (!hello.setName || hello.setName !== "rs0" || !hello.isWritablePrimary) throw new Error(`MongoDB is not a writable rs0 replica-set primary: ${JSON.stringify({ setName: hello.setName, isWritablePrimary: hello.isWritablePrimary })}`);
  const session = await mongoose.startSession();
  try {
    await session.withTransaction(async () => {
      await mongoose.connection.db.collection("phase7_transaction_probe").insertOne({ at: new Date(), probe: true }, { session });
    }, { writeConcern: { w: "majority" } });
  } finally { await session.endSession(); }
  console.log(JSON.stringify({ ok: true, replicaSet: hello.setName, writablePrimary: hello.isWritablePrimary, transaction: "committed" }, null, 2));
} finally { await mongoose.disconnect(); }
