import crypto from "node:crypto";

function sortCanonical(value: any): any {
  if (Array.isArray(value)) return value.map(sortCanonical);
  if (value && typeof value === "object") return Object.keys(value).sort().reduce((out, key) => { out[key] = sortCanonical(value[key]); return out; }, {} as Record<string, unknown>);
  return value;
}

export function canonicalizeCustodyEvent(value: Record<string, unknown>): string {
  return JSON.stringify(sortCanonical(value));
}

export function hashCustodyEvent(payload: Record<string, unknown>): string {
  return crypto.createHash("sha256").update(canonicalizeCustodyEvent(payload), "utf8").digest("hex");
}
