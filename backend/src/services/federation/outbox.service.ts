import { FederationOutbox } from "../../models/federation/phase3Models.js";

export type FederationTransport = (input: { targetParticipantId: string; eventId: string; envelope: unknown }) => Promise<{ accepted: boolean; retryable: boolean; code?: string }>;

/** Claims due records atomically. The caller supplies a real transport adapter; no fake delivery is reported. */
export async function dispatchDueFederationOutbox(transport: FederationTransport, batchSize = 20) {
  const limit = Math.max(1, Math.min(100, Math.floor(batchSize)));
  const results: Array<{ eventId: string; status: string; code?: string }> = [];
  const nowAtStart = new Date();
  const recoveredLeases = await FederationOutbox.updateMany({ status: "leased", leaseUntil: { $lte: nowAtStart }, expiresAt: { $gt: nowAtStart } }, { $set: { status: "pending", leaseUntil: null, lastFailureCode: "WORKER_LEASE_EXPIRED" } });
  const expired = await FederationOutbox.updateMany({ status: { $in: ["pending", "leased"] }, expiresAt: { $lte: new Date() } }, { $set: { status: "expired", leaseUntil: null, lastFailureCode: "DELIVERY_EXPIRED" } });
  for (let i = 0; i < limit; i += 1) {
    const now = new Date();
    const row: any = await FederationOutbox.findOneAndUpdate(
      { status: "pending", nextAttemptAt: { $lte: now }, expiresAt: { $gt: now }, $or: [{ leaseUntil: null }, { leaseUntil: { $lt: now } }] },
      { $set: { status: "leased", leaseUntil: new Date(now.getTime() + 60_000) } },
      { new: true, sort: { nextAttemptAt: 1, createdAt: 1 } },
    ).select("+envelope");
    if (!row) break;
    try {
      const response = await transport({ targetParticipantId: String(row.targetParticipantId), eventId: row.eventId, envelope: row.envelope });
      if (response.accepted) {
        row.status = "delivered"; row.deliveredAt = new Date(); row.leaseUntil = undefined; row.lastFailureCode = undefined;
      } else {
        const attempts = Number(row.attempts || 0) + 1; row.attempts = attempts;
        const dead = !response.retryable || attempts >= row.maxAttempts;
        row.status = dead ? "dead_lettered" : "pending";
        row.lastFailureCode = String(response.code || "TRANSPORT_REJECTED").slice(0, 120);
        const baseDelay = Math.min(3_600_000, 1000 * (2 ** Math.min(attempts, 12)));
        row.nextAttemptAt = new Date(Date.now() + Math.floor(baseDelay * (0.8 + Math.random() * 0.4))); row.leaseUntil = undefined;
      }
      await row.save(); results.push({ eventId: row.eventId, status: row.status, code: row.lastFailureCode });
    } catch (error) {
      const attempts = Number(row.attempts || 0) + 1; row.attempts = attempts;
      row.status = attempts >= row.maxAttempts ? "dead_lettered" : "pending";
      row.lastFailureCode = (error instanceof Error ? error.name : "TRANSPORT_ERROR").slice(0, 120);
      const baseDelay = Math.min(3_600_000, 1000 * (2 ** Math.min(attempts, 12)));
      row.nextAttemptAt = new Date(Date.now() + Math.floor(baseDelay * (0.8 + Math.random() * 0.4))); row.leaseUntil = undefined;
      await row.save(); results.push({ eventId: row.eventId, status: row.status, code: row.lastFailureCode });
    }
  }
  return { processed: results.length, recoveredLeases: Number((recoveredLeases as any).modifiedCount || 0), expired: Number((expired as any).modifiedCount || 0), results };
}
