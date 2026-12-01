import crypto from 'node:crypto';
import pg from 'pg';
const { Pool } = pg;
const url = process.env.POSTGRES_URL || process.env.DATABASE_URL;
if (!url) { console.error('POSTGRES_URL or DATABASE_URL is required'); process.exit(2); }
const org = process.env.AUDIT_ORGANIZATION_ID;
if (!org) { console.error('AUDIT_ORGANIZATION_ID is required'); process.exit(2); }
const pool = new Pool({ connectionString: url, max: 2 });
try {
  const { rows } = await pool.query(`select organization_id,actor_user_id,action,resource_type,resource_id,occurred_at,ip_address,user_agent,request_id,metadata,previous_hash,event_hash from audit_events where organization_id=$1 order by occurred_at asc,id asc`, [org]);
  let previous = null; const failures=[];
  for (const row of rows) {
    if ((row.previous_hash ?? null) !== previous) failures.push({id: row.id, reason:'previous_hash_mismatch'});
    const canonical={organizationId:row.organization_id,actorUserId:row.actor_user_id??null,action:row.action,resourceType:row.resource_type,resourceId:row.resource_id??null,occurredAt:new Date(row.occurred_at).toISOString(),ipAddress:row.ip_address??null,userAgent:row.user_agent??null,requestId:row.request_id??null,metadata:row.metadata??{},previousHash:row.previous_hash??null};
    const expected=crypto.createHash('sha256').update(JSON.stringify(canonical)).digest('hex');
    if (row.event_hash !== expected) failures.push({id: row.id, reason:'event_hash_mismatch'});
    previous=row.event_hash;
  }
  console.log(JSON.stringify({organizationId:org,events:rows.length,failures,status:failures.length?'FAIL':'PASS'},null,2));
  process.exitCode=failures.length?1:0;
} finally { await pool.end(); }
