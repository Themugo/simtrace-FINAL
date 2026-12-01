import { RepositoryBase } from "./_base.js";
export class ReportRepositoryPg extends RepositoryBase {
 async get(orgId:string,id:string){const {rows}=await this.pool().query(`select * from reports where organization_id=$1 and id=$2`,[orgId,id]);return rows[0]??null;}
 async create(x:any){const {rows}=await this.pool().query(`insert into reports(organization_id,case_id,investigation_id,template_id,title,status,generated_by,storage_uri,content_hash,metadata) values($1,$2,$3,$4,$5,$6,$7,$8,$9,$10::jsonb) returning *`,[x.organizationId,x.caseId??null,x.investigationId??null,x.templateId??null,x.title,x.status??"draft",x.generatedBy??null,x.storageUri??null,x.contentHash??null,this.json(x.metadata)]);return rows[0];}
 async list(orgId:string){const {rows}=await this.pool().query(`select * from reports where organization_id=$1 order by updated_at desc`,[orgId]);return rows;}
 async templates(orgId:string){const {rows}=await this.pool().query(`select * from report_templates where organization_id=$1 or organization_id is null order by name,version desc`,[orgId]);return rows;}
}
