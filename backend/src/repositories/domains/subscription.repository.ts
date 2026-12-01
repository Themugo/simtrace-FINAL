import { RepositoryBase } from "./_base.js";
export class SubscriptionRepositoryPg extends RepositoryBase {
 async get(orgId:string){const {rows}=await this.pool().query(`select s.*,p.code as plan_code,p.name as plan_name,p.limits,p.features from subscriptions s join subscription_plans p on p.id=s.plan_id where s.organization_id=$1`,[orgId]);return rows[0]??null;}
 async entitlements(orgId:string){const {rows}=await this.pool().query(`select * from license_entitlements where organization_id=$1 order by feature_key`,[orgId]);return rows;}
 async plans(){const {rows}=await this.pool().query(`select * from subscription_plans where active=true order by price_minor nulls first,name`);return rows;}
}
