import { RepositoryBase } from "./_base.js";
export class OrganizationRepositoryPg extends RepositoryBase {
 async get(id:string){const {rows}=await this.pool().query(`select * from organizations where id=$1`,[id]);return rows[0]??null;}
 async create(x:any){const {rows}=await this.pool().query(`insert into organizations(name,slug,type,status,owner_user_id) values($1,$2,$3,$4,$5) returning *`,[x.name,x.slug,x.type??"enterprise",x.status??"active",x.ownerUserId??null]);return rows[0];}
 async update(id:string,p:any){const allowed=["name","slug","type","status","owner_user_id"];const keys=Object.keys(p).filter(k=>allowed.includes(k));if(!keys.length)return this.get(id);const vals=keys.map(k=>p[k]);const set=keys.map((k,i)=>`${k}=$${i+2}`).join(",");const {rows}=await this.pool().query(`update organizations set ${set} where id=$1 returning *`,[id,...vals]);return rows[0]??null;}
 async list(limit=100){const {rows}=await this.pool().query(`select * from organizations order by created_at desc limit $1`,[this.limit(limit)]);return rows;}
}
