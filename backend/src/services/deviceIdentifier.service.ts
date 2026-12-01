import { createHmac } from "node:crypto";
import { env } from "../config/environment.js";
import { AppError } from "../utils/AppError.js";

export function normalizeDeviceIdentifier(value: string): string {
  return value.replace(/[\s-]/g, "");
}

export function isValidDeviceIdentifier(value: string): boolean {
  const normalized = normalizeDeviceIdentifier(value);
  if (!/^\d{15,17}$/.test(normalized)) return false;
  if (normalized.length !== 15) return true;
  const sum = normalized.split("").reduce((total, char, index) => {
    let digit = Number(char);
    if ((normalized.length - index) % 2 === 0) {
      digit *= 2;
      if (digit > 9) digit -= 9;
    }
    return total + digit;
  }, 0);
  return sum % 10 === 0;
}

export function hashDeviceIdentifier(value: string): string {
  const normalized = normalizeDeviceIdentifier(value);
  const key = env.DEVICE_IDENTIFIER_HMAC_KEY ??
    (env.NODE_ENV === "production" ? undefined : env.JWT_SECRET);
  if (!key || key.length < 32) {
    throw new AppError(
      "Device registration is unavailable until DEVICE_IDENTIFIER_HMAC_KEY is configured.",
      503,
      "DEVICE_IDENTIFIER_HASH_KEY_UNAVAILABLE",
    );
  }
  return createHmac("sha256", key)
    .update(`simtrace:device-identifier:v1:${normalized}`)
    .digest("hex");
}

export function maskDeviceIdentifier(value: string): string {
  const normalized = normalizeDeviceIdentifier(value);
  return `${"•".repeat(Math.max(0, normalized.length - 4))}${normalized.slice(-4)}`;
}

/** Domain-separated HMAC for new typed identifier observations. Legacy hashes remain unchanged. */
export function hashTypedDeviceIdentifier(type: string, value: string): string {
  const normalized = normalizeDeviceIdentifier(value).toUpperCase();
  return hashDeviceIdentifier(`${type.toLowerCase()}:${normalized}`);
}
