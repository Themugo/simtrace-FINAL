/**
 * SIMTRACE-BEACON-V1 — rotating, unlinkable BLE beacon tokens.
 *
 * A protected device holds a 32-byte beacon secret (issued once, kept in the platform
 * keystore). Every ROTATION period it advertises:
 *
 *   token(epoch) = HMAC-SHA256(secret, "SIMTRACE-BEACON-V1" ‖ u32be(keyVersion) ‖ u64be(epoch))[0..16]
 *   epoch        = floor(unixSeconds / rotationPeriodSeconds)            (global, synchronised)
 *
 * The 16-byte token is carried as a 128-bit service UUID in the BLE scan response, beside
 * the fixed SIMTRACE marker service UUID in the advertisement (full form, Android). iOS can
 * advertise only one 128-bit UUID, in the foreground, so iPhones use the compact form: the
 * token UUID with local name "STB1" (see docs/recovery-network/MOBILE-BLE-CAPABILITY-REPORT.md).
 * The server receives only the token and is agnostic to the form. It contains no IMEI, serial,
 * phone number, IMSI, ICCID, MAC or account identifier, and two tokens from different
 * epochs cannot be linked without the secret. Rotation is globally synchronised so the
 * rotation instant itself does not link consecutive tokens.
 *
 * The server never stores raw tokens. It indexes HMAC-SHA256(indexKey, tokenHex) for the
 * epochs of devices that have an ACTIVE recovery case only; beacons of devices that are
 * not lost cannot be resolved by anyone.
 */
import crypto from "node:crypto";

export const BEACON_ALGORITHM = "SIMTRACE-BEACON-V1";
/** Fixed marker service UUID (random, not SIG-assigned; 128-bit UUIDs need no assignment). */
export const SIMTRACE_BEACON_SERVICE_UUID = "5a1c7e3a-9b2d-4f6e-8c41-73d0e2b6a915";
export const BEACON_SECRET_BYTES = 32;
export const BEACON_TOKEN_BYTES = 16;

export function epochOf(at: Date | number, rotationPeriodSeconds: number): number {
  const ms = at instanceof Date ? at.getTime() : at;
  return Math.floor(ms / 1000 / rotationPeriodSeconds);
}

export function epochBounds(epoch: number, rotationPeriodSeconds: number): { start: Date; end: Date } {
  return { start: new Date(epoch * rotationPeriodSeconds * 1000), end: new Date((epoch + 1) * rotationPeriodSeconds * 1000) };
}

export function generateBeaconSecret(): Buffer {
  return crypto.randomBytes(BEACON_SECRET_BYTES);
}

export function beaconToken(secret: Buffer, keyVersion: number, epoch: number): string {
  if (secret.length !== BEACON_SECRET_BYTES) throw new Error("Beacon secret must be 32 bytes");
  if (!Number.isInteger(keyVersion) || keyVersion < 1 || keyVersion > 0xffffffff) throw new Error("Invalid beacon key version");
  if (!Number.isSafeInteger(epoch) || epoch < 0) throw new Error("Invalid beacon epoch");
  const message = Buffer.alloc(BEACON_ALGORITHM.length + 12);
  message.write(BEACON_ALGORITHM, 0, "ascii");
  message.writeUInt32BE(keyVersion, BEACON_ALGORITHM.length);
  message.writeBigUInt64BE(BigInt(epoch), BEACON_ALGORITHM.length + 4);
  const token = crypto.createHmac("sha256", secret).update(message).digest().subarray(0, BEACON_TOKEN_BYTES);
  // A token must never collide with the fixed marker UUID.
  return token.toString("hex");
}

export function tokenToUuid(tokenHex: string): string {
  if (!/^[0-9a-f]{32}$/.test(tokenHex)) throw new Error("Invalid beacon token");
  return `${tokenHex.slice(0, 8)}-${tokenHex.slice(8, 12)}-${tokenHex.slice(12, 16)}-${tokenHex.slice(16, 20)}-${tokenHex.slice(20)}`;
}

/** Accepts a 32-hex token or its UUID form as observed over BLE; returns normalised lowercase hex or null. */
export function normaliseObservedToken(value: unknown): string | null {
  if (typeof value !== "string") return null;
  const hex = value.trim().toLowerCase().replace(/-/g, "");
  if (!/^[0-9a-f]{32}$/.test(hex)) return null;
  if (hex === SIMTRACE_BEACON_SERVICE_UUID.replace(/-/g, "")) return null;
  return hex;
}

/** Server-side index digest: tokens are looked up by keyed digest, never stored raw. */
export function tokenIndexDigest(indexKey: Buffer, tokenHex: string): string {
  return crypto.createHmac("sha256", indexKey).update(`${BEACON_ALGORITHM}:index:${tokenHex}`).digest("hex");
}
