import { RepositoryBase } from "./_base.js";
export class InvestigationRepositoryPg extends RepositoryBase {
 async get(orgId:string,id:string){const {rows}=await this.pool().query(`select * from investigations where organization_id=$1 and id=$2`,[orgId,id]);return rows[0]??null;}
 async create(x:any){const {rows}=await this.pool().query(`insert into investigations(organization_id,case_id,title,status,lead_user_id,objective,metadata) values($1,$2,$3,$4,$5,$6,$7::jsonb) returning *`,[x.organizationId,x.caseId??null,x.title,x.status??"active",x.leadUserId??null,x.objective??null,this.json(x.metadata)]);return rows[0];}
 async list(orgId:string){const {rows}=await this.pool().query(`select * from investigations where organization_id=$1 order by updated_at desc`,[orgId]);return rows;}
}
