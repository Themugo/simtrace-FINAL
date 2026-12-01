import mongoose from "mongoose";
import { connectDatabase } from "../src/config/database.js";
import { Device } from "../src/models/device.model.js";
import { hashDeviceIdentifier } from "../src/services/deviceIdentifier.service.js";

async function main() {
  const apply = process.argv.includes("--apply");
  await connectDatabase();
  const cursor = Device.find({ imei: { $exists: true, $ne: "" } }).select("+imei").cursor();
  let scanned = 0;
  let alreadyHashed = 0;
  let updated = 0;
  let conflicts = 0;

  try {
    for await (const device of cursor) {
      scanned += 1;
      if (device.imeiHash) {
        alreadyHashed += 1;
        continue;
      }
      const hash = hashDeviceIdentifier(device.imei);
      const collision = await Device.findOne({ imeiHash: hash }).select("_id");
      if (collision && String(collision._id) !== String(device._id)) {
        conflicts += 1;
        continue;
      }
      if (apply) {
        await Device.updateOne({ _id: device._id, $or: [{ imeiHash: { $exists: false } }, { imeiHash: null }] }, {
          $set: { imeiHash: hash },
        });
        updated += 1;
      }
    }
  } finally {
    await mongoose.disconnect();
  }

  process.stdout.write(JSON.stringify({
    mode: apply ? "apply" : "dry-run",
    scanned,
    alreadyHashed,
    wouldUpdate: apply ? undefined : scanned - alreadyHashed - conflicts,
    updated: apply ? updated : undefined,
    conflicts,
  }, null, 2) + "\n");
}

main().catch(async (error) => {
  process.stderr.write(`Device identifier hash migration failed: ${error instanceof Error ? error.message : "unknown error"}\n`);
  await mongoose.disconnect().catch(() => undefined);
  process.exitCode = 1;
});
