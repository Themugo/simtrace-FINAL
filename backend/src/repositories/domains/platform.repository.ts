import { RepositoryBase } from './_base.js';

export class PlatformRepositoryPg extends RepositoryBase {
  async notifications(orgId: string, userId: string, unreadOnly = false, limit = 100) {
    const p: any[] = [orgId, userId];
    let sql = `select * from notifications where organization_id=$1 and user_id=$2`;
    if (unreadOnly) sql += ` and read=false`;
    p.push(this.limit(limit));
    sql += ` order by created_at desc limit $3`;
    const { rows } = await this.pool().query(sql, p);
    return rows;
  }
  async markNotificationRead(orgId: string, userId: string, id: string) {
    const { rows } = await this.pool().query(`update notifications set read=true where organization_id=$1 and user_id=$2 and id=$3 returning *`, [orgId,userId,id]);
    return rows[0] ?? null;
  }
  async createNotification(x: any) {
    const { rows } = await this.pool().query(`insert into notifications(organization_id,user_id,type,title,message,priority) values($1,$2,$3,$4,$5,$6) returning *`, [x.organizationId,x.userId,x.type,x.title,x.message,x.priority ?? 'medium']);
    return rows[0];
  }
  async systemEvents(orgId: string, limit = 100) {
    const { rows } = await this.pool().query(`select * from system_events where organization_id=$1 order by created_at desc limit $2`, [orgId,this.limit(limit)]);
    return rows;
  }
  async appendSystemEvent(x: any) {
    const { rows } = await this.pool().query(`insert into system_events(organization_id,event_type,source,payload,severity) values($1,$2,$3,$4::jsonb,$5) returning *`, [x.organizationId ?? null,x.eventType,x.source,this.json(x.payload),x.severity ?? 'info']);
    return rows[0];
  }
  async presence(orgId: string, userId?: string) {
    const p: any[] = [orgId]; let sql = `select * from user_presence where organization_id=$1`;
    if (userId) { p.push(userId); sql += ` and user_id=$2`; }
    sql += ` order by last_seen desc`;
    const { rows } = await this.pool().query(sql,p); return rows;
  }
  async upsertPresence(x: any) {
    const { rows } = await this.pool().query(`insert into user_presence(organization_id,user_id,socket_id,status,last_seen,device_info) values($1,$2,$3,$4,coalesce($5,now()),$6) on conflict(socket_id) do update set status=excluded.status,last_seen=excluded.last_seen,device_info=excluded.device_info returning *`, [x.organizationId,x.userId,x.socketId,x.status ?? 'online',x.lastSeen ?? null,x.deviceInfo ?? null]);
    return rows[0];
  }
  async removePresence(socketId: string) { await this.pool().query(`delete from user_presence where socket_id=$1`,[socketId]); }
}
