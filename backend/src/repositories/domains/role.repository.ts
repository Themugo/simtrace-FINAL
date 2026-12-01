import { RepositoryBase } from "./_base.js";
export class RoleRepositoryPg extends RepositoryBase {
 async get(orgId:string,id:string){const {rows}=await this.pool().query(`select * from roles where organization_id=$1 and id=$2`,[orgId,id]);return rows[0]??null;}
 async list(orgId:string){const {rows}=await this.pool().query(`select * from roles where organization_id=$1 order by name`,[orgId]);return rows;}
 async permissions(orgId:string,id:string){const {rows}=await this.pool().query(`select p.* from permissions p join role_permissions rp on rp.permission_id=p.id join roles r on r.id=rp.role_id where r.organization_id=$1 and r.id=$2 order by p.key`,[orgId,id]);return rows;}
}
