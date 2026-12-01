import crypto from "node:crypto";

export interface AuditHashInput { organizationId: string | null; actorUserId: string | null; action: string; resourceType: string; resourceId: string | null; occurredAt: string; ipAddress: string | null; userAgent: string | null; requestId: string | null; metadata: unknown; previousHash: string | null; }
export function computeAuditHash(input: AuditHashInput): string {
  return crypto.createHash("sha256").update(JSON.stringify(input)).digest("hex");
}
