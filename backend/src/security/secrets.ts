import crypto from "node:crypto";

const SECRET_NAME = /(PASSWORD|PASS|SECRET|TOKEN|KEY|PRIVATE|CREDENTIAL|DATABASE_URL|POSTGRES_URL|REDIS_URL)/i;

export function isSecretName(name: string): boolean { return SECRET_NAME.test(name); }
export function redactSecret(value: unknown): string { return value == null ? "" : "[REDACTED]"; }
export function configFingerprint(entries: Record<string, unknown>): string {
  const safe = Object.keys(entries).sort().reduce<Record<string, string>>((acc, key) => {
    acc[key] = isSecretName(key) ? "[REDACTED]" : String(entries[key] ?? "");
    return acc;
  }, {});
  return crypto.createHash("sha256").update(JSON.stringify(safe)).digest("hex");
}
