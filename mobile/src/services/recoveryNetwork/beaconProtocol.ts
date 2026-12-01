/**
 * SIMTRACE-BEACON-V1 on the device (pure; no native or Expo dependencies).
 *
 *   token(epoch) = HMAC-SHA256(secret, "SIMTRACE-BEACON-V1" ‖ u32be(keyVersion) ‖ u64be(epoch))[0..16]
 *   epoch        = floor(unixSeconds / rotationPeriodSeconds)
 *
 * Must match backend/src/services/recoveryNetwork/beaconProtocol.ts byte-for-byte; both are
 * verified against docs/recovery-network/beacon-test-vectors.json. The token carries no IMEI,
 * serial, phone number, SIM, MAC or account identifier.
 */
import CryptoJS from "crypto-js";

export const BEACON_ALGORITHM = "SIMTRACE-BEACON-V1";
export const SIMTRACE_BEACON_SERVICE_UUID = "5a1c7e3a-9b2d-4f6e-8c41-73d0e2b6a915";
/**
 * Compact form (iOS advertisers): iOS fits only one 128-bit service UUID in its advertisement,
 * so it advertises the token UUID with this local name instead of the marker UUID.
 */
export const SIMTRACE_BEACON_LOCAL_NAME = "STB1";
type WordArray = ReturnType<typeof CryptoJS.enc.Hex.parse>;
const MARKER_HEX = SIMTRACE_BEACON_SERVICE_UUID.replace(/-/g, "");
const SIG_BASE_SUFFIX = "00001000800000805f9b34fb";

export function epochOf(unixMs: number, rotationPeriodSeconds: number): number {
  return Math.floor(unixMs / 1000 / rotationPeriodSeconds);
}

/** Milliseconds until the next globally synchronised rotation instant. */
export function msUntilNextEpoch(unixMs: number, rotationPeriodSeconds: number): number {
  const periodMs = rotationPeriodSeconds * 1000;
  return periodMs - (unixMs % periodMs);
}

function u32be(value: number): string {
  return [24, 16, 8, 0].map((shift) => ((value >>> shift) & 0xff).toString(16).padStart(2, "0")).join("");
}

function u64be(value: number): string {
  const high = Math.floor(value / 0x100000000);
  const low = value >>> 0;
  return u32be(high) + u32be(low);
}

function base64UrlToWords(value: string): WordArray {
  const b64 = value.replace(/-/g, "+").replace(/_/g, "/").padEnd(Math.ceil(value.length / 4) * 4, "=");
  return CryptoJS.enc.Base64.parse(b64);
}

/** Secret as issued by the server (base64url) or hex (test vectors). */
export function parseSecret(secret: string, encoding: "base64url" | "hex" = "base64url"): WordArray {
  const words = encoding === "hex" ? CryptoJS.enc.Hex.parse(secret) : base64UrlToWords(secret);
  if (words.sigBytes !== 32) throw new Error("Beacon secret must be 32 bytes");
  return words;
}

export function beaconToken(secret: WordArray, keyVersion: number, epoch: number): string {
  if (secret.sigBytes !== 32) throw new Error("Beacon secret must be 32 bytes");
  if (!Number.isInteger(keyVersion) || keyVersion < 1 || keyVersion > 0xffffffff) throw new Error("Invalid beacon key version");
  if (!Number.isSafeInteger(epoch) || epoch < 0) throw new Error("Invalid beacon epoch");
  const message = CryptoJS.enc.Latin1.parse(BEACON_ALGORITHM).concat(CryptoJS.enc.Hex.parse(u32be(keyVersion) + u64be(epoch)));
  return CryptoJS.HmacSHA256(message, secret).toString(CryptoJS.enc.Hex).slice(0, 32);
}

export function tokenToUuid(tokenHex: string): string {
  if (!/^[0-9a-f]{32}$/.test(tokenHex)) throw new Error("Invalid beacon token");
  return `${tokenHex.slice(0, 8)}-${tokenHex.slice(8, 12)}-${tokenHex.slice(12, 16)}-${tokenHex.slice(16, 20)}-${tokenHex.slice(20)}`;
}

/**
 * From the 128-bit service UUIDs seen in one BLE advertisement (+ scan response), return the
 * SIMTRACE token, or null when the advertisement is not a SIMTRACE beacon. Requires the fixed
 * marker UUID and exactly one other non-SIG 128-bit UUID.
 */
export function tokenFromServiceUuids(serviceUuids: string[] | null | undefined): string | null {
  if (!serviceUuids?.length) return null;
  const hexes = serviceUuids.map((uuid) => uuid.trim().toLowerCase().replace(/-/g, "")).filter((hex) => /^[0-9a-f]{32}$/.test(hex));
  if (!hexes.includes(MARKER_HEX)) return null;
  // Platform APIs expand 16/32-bit SIG UUIDs onto the Bluetooth base UUID; those are never tokens.
  const others = Array.from(new Set(hexes.filter((hex) => hex !== MARKER_HEX && !hex.endsWith(SIG_BASE_SUFFIX))));
  return others.length === 1 ? others[0] : null;
}

/** Full form (marker UUID + token UUID) or compact form (local name STB1 + exactly one token UUID). */
export function tokenFromAdvertisement(advertisement: { serviceUuids?: string[] | null; localName?: string | null }): string | null {
  const full = tokenFromServiceUuids(advertisement.serviceUuids);
  if (full) return full;
  if (advertisement.localName !== SIMTRACE_BEACON_LOCAL_NAME) return null;
  const hexes = (advertisement.serviceUuids ?? []).map((uuid) => uuid.trim().toLowerCase().replace(/-/g, ""))
    .filter((hex) => /^[0-9a-f]{32}$/.test(hex) && hex !== MARKER_HEX && !hex.endsWith(SIG_BASE_SUFFIX));
  const unique = Array.from(new Set(hexes));
  return unique.length === 1 ? unique[0] : null;
}
