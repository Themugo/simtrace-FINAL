import { RepositoryBase } from "./_base.js";
import { AppError } from "../../utils/AppError.js";
export class SimRepositoryPg extends RepositoryBase {
 async get(orgId:string,id:string){const {rows}=await this.pool().query(`select * from sims where organization_id=$1 and id=$2`,[orgId,id]);return rows[0]??null;}
 async findByTrackingId(orgId:string,trackingId:string){const {rows}=await this.pool().query(`select * from sims where organization_id=$1 and tracking_id=$2`,[orgId,trackingId]);return rows[0]??null;}
 async findByIdentifiers(orgId:string,x:any){const p:any[]=[orgId];const clauses:string[]=[];for(const k of ["iccid","imsi","msisdn"]){if(x[k]){p.push(x[k]);clauses.push(`${k}=$${p.length}`);}}if(!clauses.length)return null;const {rows}=await this.pool().query(`select * from sims where organization_id=$1 and (${clauses.join(" or ")}) limit 1`,p);return rows[0]??null;}
 async upsert(x:any){const {rows}=await this.pool().query(`insert into sims(organization_id,tracking_id,iccid,imsi,msisdn,operator_id,status,metadata) values($1,$2,$3,$4,$5,$6,$7,$8::jsonb) on conflict(organization_id,tracking_id) do update set iccid=excluded.iccid,imsi=excluded.imsi,msisdn=excluded.msisdn,operator_id=excluded.operator_id,status=excluded.status,metadata=sims.metadata||excluded.metadata,updated_at=now() returning *`,[x.organizationId,x.trackingId,x.iccid??null,x.imsi??null,x.msisdn??null,x.operatorId??null,x.status??"active",this.json(x.metadata)]);return rows[0];}
 async swap(orgId:string,deviceId:string,oldSimId:string|undefined,newSimId:string,source='application'){
  const c=await this.pool().connect();
  try {
    await c.query('begin');
    const device = await c.query(
      `select id from devices where organization_id=$1 and id=$2 for update`,
      [orgId,deviceId],
    );
    if (!device.rows[0]) throw AppError.notFound("Device not found");

    const nextSim = await c.query(
      `select id from sims where organization_id=$1 and id=$2 for update`,
      [orgId,newSimId],
    );
    if (!nextSim.rows[0]) throw AppError.notFound("New SIM not found");

    const active = await c.query(
      `select sim_id from device_sim_assignments where organization_id=$1 and device_id=$2 and ended_at is null for update`,
      [orgId,deviceId],
    );
    const currentSimId = active.rows[0]?.sim_id ? String(active.rows[0].sim_id) : undefined;
    if (currentSimId && currentSimId !== oldSimId) {
      throw new AppError("The active SIM assignment changed. Refresh the device record and retry.",409,"SIM_SWAP_CONFLICT");
    }
    if (!currentSimId && oldSimId) {
      throw new AppError("The supplied old SIM is not currently assigned to this device.",409,"SIM_SWAP_CONFLICT");
    }

    const existingAssignment = await c.query(
      `select device_id from device_sim_assignments where organization_id=$1 and sim_id=$2 and ended_at is null for update`,
      [orgId,newSimId],
    );
    if (existingAssignment.rows[0] && String(existingAssignment.rows[0].device_id) !== deviceId) {
      throw new AppError("The new SIM is already assigned to another device.",409,"SIM_ALREADY_ASSIGNED");
    }

    if (currentSimId) {
      await c.query(
        `update device_sim_assignments set ended_at=now() where organization_id=$1 and device_id=$2 and sim_id=$3 and ended_at is null`,
        [orgId,deviceId,currentSimId],
      );
    }
    const {rows}=await c.query(
      `insert into device_sim_assignments(organization_id,device_id,sim_id,started_at,source) values($1,$2,$3,now(),$4) returning *`,
      [orgId,deviceId,newSimId,source],
    );
    await c.query('commit');
    return rows[0];
  } catch(e) {
    await c.query('rollback');
    throw e;
  } finally {
    c.release();
  }
 }
 async list(orgId:string,limit=100){const {rows}=await this.pool().query(`select * from sims where organization_id=$1 order by updated_at desc limit $2`,[orgId,this.limit(limit)]);return rows;}
}
