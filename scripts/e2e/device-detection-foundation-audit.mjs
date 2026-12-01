import fs from "node:fs";
import path from "node:path";
import assert from "node:assert/strict";

const root = process.cwd();
const modelPath = path.join(root, "backend/src/models/deviceDetectionObservation.model.ts");
const servicePath = path.join(root, "backend/src/services/deviceDetection.service.ts");
const model = fs.readFileSync(modelPath, "utf8");
const service = fs.readFileSync(servicePath, "utf8");
const checks = [
  ["canonical Device reference", model.includes('ref: "Device"')],
  ["recovery case reference", model.includes('ref: "LostDeviceReport"')],
  ["privacy-preserving identifier hash", model.includes("observedIdentifierHash") && model.includes("select: false")],
  ["location fields private by default", model.includes("latitude: { type: Number, min: -90, max: 90, select: false }") && model.includes("longitude: { type: Number, min: -180, max: 180, select: false }")],
  ["scanner source allowlist", service.includes("scanner.allowedSources.includes(input.source)")],
  ["raw identifier rejection", service.includes("RAW_OR_INVALID_IDENTIFIER")],
  ["observation freshness enforcement", service.includes("OBSERVATION_TIME_OUT_OF_RANGE")],
  ["coordinates validated", service.includes("INVALID_COORDINATES")],
  ["no automatic recovery transition", service.includes('verification: "unmatched"') && service.includes("never marks a device found or recovered")],
  ["model exported", fs.readFileSync(path.join(root, "backend/src/models/index.ts"), "utf8").includes("DeviceDetectionObservation")],
];
for (const [name, passed] of checks) {
  console.log(`${passed ? "PASS" : "FAIL"} ${name}`);
  assert.ok(passed, `Failed: ${name}`);
}
console.log(`Detection foundation static audit: ${checks.length}/${checks.length} passed`);
