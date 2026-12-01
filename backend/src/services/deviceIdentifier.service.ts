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

// ── Typed identifier validation (recovery profiles, owner verification) ─────

export type TypedIdentifierType = "imei1" | "imei2" | "serial_number" | "eid" | "meid" | "manufacturer_id";
export type TypedIdentifierValidation =
  | { valid: true; type: TypedIdentifierType; normalized: string; masked: string }
  | { valid: false; type: TypedIdentifierType; reason: string };

function luhnValid(digits: string): boolean {
  let sum = 0;
  for (let index = 0; index < digits.length; index += 1) {
    let digit = Number(digits[digits.length - 1 - index]);
    if (index % 2 === 1) { digit *= 2; if (digit > 9) digit -= 9; }
    sum += digit;
  }
  return sum % 10 === 0;
}

/** EID (GSMA SGP.29): 32 decimal digits starting with "89"; the full number taken mod 97 must equal 1. */
function eidValid(digits: string): boolean {
  if (!/^89\d{30}$/.test(digits)) return false;
  let remainder = 0;
  for (const char of digits) remainder = (remainder * 10 + Number(char)) % 97;
  return remainder === 1;
}

/**
 * Validates a device identifier by type. Values are normalised (whitespace and dashes removed,
 * upper-cased) and never logged; callers persist only `hashTypedDeviceIdentifier` and `masked`.
 */
export function validateTypedIdentifier(type: TypedIdentifierType, value: unknown): TypedIdentifierValidation {
  if (typeof value !== "string" || value.length > 80) return { valid: false, type, reason: "identifier_malformed" };
  const normalized = normalizeDeviceIdentifier(value).toUpperCase();
  const ok = (): TypedIdentifierValidation => ({ valid: true, type, normalized, masked: maskDeviceIdentifier(normalized) });
  switch (type) {
    case "imei1":
    case "imei2":
      if (!/^\d{15}$/.test(normalized)) return { valid: false, type, reason: "imei_must_be_15_digits" };
      if (/^(\d)\1{14}$/.test(normalized)) return { valid: false, type, reason: "imei_placeholder" };
      return luhnValid(normalized) ? ok() : { valid: false, type, reason: "imei_check_digit" };
    case "serial_number":
      if (!/^[A-Z0-9]{4,40}$/.test(normalized)) return { valid: false, type, reason: "serial_format" };
      if (/^(.)\1+$/.test(normalized)) return { valid: false, type, reason: "serial_placeholder" };
      return ok();
    case "eid":
      return eidValid(normalized) ? ok() : { valid: false, type, reason: "eid_check_digits" };
    case "meid":
      // 14 hexadecimal digits (with an optional 15th check digit) or the 18-digit decimal form.
      return /^[0-9A-F]{14,15}$/.test(normalized) || /^\d{18}$/.test(normalized) ? ok() : { valid: false, type, reason: "meid_format" };
    case "manufacturer_id":
      return /^[A-Z0-9]{4,64}$/.test(normalized) ? ok() : { valid: false, type, reason: "manufacturer_id_format" };
    default:
      return { valid: false, type, reason: "identifier_type_unsupported" };
  }
}

/**
 * Protected identifier lookup key. IMEIs use the canonical device HMAC so the value can be
 * compared with `devices.imeiHash`; other types use the domain-separated typed HMAC.
 */
export function protectedIdentifierHash(type: TypedIdentifierType, normalized: string): string {
  return type === "imei1" || type === "imei2" ? hashDeviceIdentifier(normalized) : hashTypedDeviceIdentifier(type, normalized);
}
