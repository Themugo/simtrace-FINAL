import crypto from "node:crypto";
import { RepositoryBase } from "./_base.js";

export class AuditRepositoryPg extends RepositoryBase {
  async append(x: any): Promise<void> {
    const client = await this.pool().connect();
    try {
      await client.query("begin");
      const organizationId = x.organizationId ?? null;
      if (organizationId) await client.query("select pg_advisory_xact_lock(hashtext($1))", [`audit:${organizationId}`]);
      const previous = organizationId
        ? await client.query(`select event_hash from audit_events where organization_id=$1 order by occurred_at desc, id desc limit 1`, [organizationId])
        : { rows: [] };
      const previousHash = previous.rows[0]?.event_hash ?? null;
      const occurredAt = x.occurredAt ? new Date(x.occurredAt).toISOString() : new Date().toISOString();
      const canonical = { organizationId, actorUserId: x.actorUserId ?? null, action: x.action, resourceType: x.resourceType, resourceId: x.resourceId ?? null, occurredAt, ipAddress: x.ipAddress ?? null, userAgent: x.userAgent ?? null, requestId: x.requestId ?? null, metadata: x.metadata ?? {}, previousHash };
      const eventHash = crypto.createHash("sha256").update(JSON.stringify(canonical)).digest("hex");
      await client.query(`insert into audit_events(organization_id,actor_user_id,action,resource_type,resource_id,occurred_at,ip_address,user_agent,request_id,metadata,previous_hash,event_hash) values($1,$2,$3,$4,$5,$6,$7,$8,$9,$10::jsonb,$11,$12)`, [organizationId, x.actorUserId ?? null, x.action, x.resourceType, x.resourceId ?? null, occurredAt, x.ipAddress ?? null, x.userAgent ?? null, x.requestId ?? null, this.json(x.metadata), previousHash, eventHash]);
      await client.query("commit");
    } catch (error) { await client.query("rollback"); throw error; } finally { client.release(); }
  }
  async list(orgId:string,limit=100){const {rows}=await this.pool().query(`select * from audit_events where organization_id=$1 order by occurred_at desc limit $2`,[orgId,this.limit(limit)]);return rows;}
}
