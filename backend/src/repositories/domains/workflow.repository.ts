import { RepositoryBase } from './_base.js';

export class WorkflowRepositoryPg extends RepositoryBase {
  async upsert(x: { organizationId: string; namespace: string; key: string; status?: string; data?: unknown; createdBy?: string }) {
    const { rows } = await this.pool().query(
      `insert into workflow_records(organization_id,namespace,record_key,status,data,created_by)
       values($1,$2,$3,$4,$5::jsonb,$6)
       on conflict(organization_id,namespace,record_key)
       do update set status=excluded.status,data=excluded.data,updated_at=now()
       returning *`,
      [x.organizationId, x.namespace, x.key, x.status ?? 'active', JSON.stringify(x.data ?? {}), x.createdBy ?? null]
    );
    return rows[0];
  }
  async get(orgId: string, namespace: string, key: string) {
    const { rows } = await this.pool().query(`select * from workflow_records where organization_id=$1 and namespace=$2 and record_key=$3`, [orgId, namespace, key]);
    return rows[0] ?? null;
  }
  async list(orgId: string, namespace: string, status?: string, limit = 100) {
    const params: any[] = [orgId, namespace];
    let sql = `select * from workflow_records where organization_id=$1 and namespace=$2`;
    if (status) { params.push(status); sql += ` and status=$${params.length}`; }
    params.push(Math.min(Math.max(limit, 1), 500));
    sql += ` order by updated_at desc limit $${params.length}`;
    const { rows } = await this.pool().query(sql, params);
    return rows;
  }
  async patch(orgId: string, namespace: string, key: string, patch: Record<string, unknown>, status?: string) {
    const current = await this.get(orgId, namespace, key);
    if (!current) return null;
    const data = { ...(current.data ?? {}), ...patch };
    const { rows } = await this.pool().query(
      `update workflow_records set data=$4::jsonb,status=coalesce($5,status),updated_at=now() where organization_id=$1 and namespace=$2 and record_key=$3 returning *`,
      [orgId, namespace, key, JSON.stringify(data), status ?? null]
    );
    return rows[0] ?? null;
  }
  async remove(orgId: string, namespace: string, key: string) {
    const { rows } = await this.pool().query(`delete from workflow_records where organization_id=$1 and namespace=$2 and record_key=$3 returning id`, [orgId, namespace, key]);
    return !!rows[0];
  }
}
