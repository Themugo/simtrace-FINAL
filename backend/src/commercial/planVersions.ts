import crypto from "node:crypto";
import { getPostgresPool } from "../db/postgres.js";

export type PlanSnapshot = {
  code: string; name: string; description: string | null; priceMinor: string;
  currency: string; billingInterval: "monthly" | "yearly" | "one_time";
  intervalCount: number; trialDays: number; targetCustomerTypes: string[];
  limits: Record<string, unknown>; features: Record<string, unknown>;
  entitlements: Array<{ featureKey: string; enabled: boolean; quantity: string | null }>;
};



export async function activatePlanAndPublishInitialVersion(planId:string,actorId:string) {
  const pool=getPostgresPool();
  const client=await pool.connect();
  try {
    await client.query("begin");
    const found=await client.query(
      `select id,code,name,description,price_minor,currency,billing_interval,interval_count,
              trial_days,target_customer_types,limits,features,active,created_by,current_version_id
         from subscription_plans where id=$1 for update`,[planId]);
    const plan=found.rows[0];
    if(!plan) throw new Error("PLAN_NOT_FOUND");
    if(String(plan.created_by)===actorId) throw new Error("PLAN_ACTIVATION_MAKER_CHECKER_REQUIRED");
    if(plan.active) throw new Error("PLAN_ALREADY_ACTIVE");
    await client.query(`update subscription_plans set active=true,activated_by=$2,updated_at=now() where id=$1`,[planId,actorId]);
    let versionId=plan.current_version_id;
    if(!versionId) {
      const entitlements=await client.query(
        `select feature_key,enabled,quantity from commercial_plan_entitlements where plan_id=$1 order by feature_key`,[planId]);
      const snapshot:PlanSnapshot={
        code:String(plan.code),name:String(plan.name),description:plan.description==null?null:String(plan.description),
        priceMinor:String(plan.price_minor),currency:String(plan.currency||"KES").toUpperCase(),
        billingInterval:plan.billing_interval,intervalCount:Number(plan.interval_count||1),
        trialDays:Number(plan.trial_days||0),targetCustomerTypes:plan.target_customer_types||[],
        limits:plan.limits||{},features:plan.features||{},
        entitlements:entitlements.rows.map((row:any)=>({featureKey:String(row.feature_key),enabled:Boolean(row.enabled),quantity:row.quantity==null?null:String(row.quantity)})),
      };
      const serialized=JSON.stringify(snapshot);
      const digest=crypto.createHash("sha256").update(serialized).digest("hex");
      const inserted=await client.query(
        `insert into commercial_plan_versions
          (plan_id,version_number,snapshot,change_reason,status,created_by,approved_by,approved_at,published_at,published_by,snapshot_sha256)
         values($1,1,$2::jsonb,'Initial immutable plan snapshot approved during independent plan activation','published',$3,$4,now(),now(),$4,$5)
         returning id`,
        [planId,serialized,plan.created_by,actorId,digest]);
      versionId=inserted.rows[0].id;
      await client.query(`update subscription_plans set current_version_id=$2 where id=$1`,[planId,versionId]);
      await client.query(`update subscriptions set plan_version_id=$2 where plan_id=$1 and plan_version_id is null`,[planId,versionId]);
    }
    const updated=await client.query(`select * from subscription_plans where id=$1`,[planId]);
    await client.query(
      `insert into commercial_audit_events(actor_user_id,action,resource_type,resource_id,after_state)
       values($1,'plan.activated_with_initial_version','subscription_plan',$2,$3::jsonb)`,
      [actorId,planId,JSON.stringify({planVersionId:versionId})]);
    await client.query("commit");
    return {plan:updated.rows[0],initialPlanVersionId:versionId};
  } catch(error) { await client.query("rollback").catch(()=>undefined); throw error; }
  finally { client.release(); }
}

export async function createInitialPublishedPlanVersion(planId:string,createdBy:string,approvedBy:string) {
  if(createdBy===approvedBy) throw new Error("PLAN_VERSION_MAKER_CHECKER_REQUIRED");
  const pool=getPostgresPool();
  const client=await pool.connect();
  try {
    await client.query("begin");
    const planResult=await client.query(
      `select id,code,name,description,price_minor,currency,billing_interval,interval_count,
              trial_days,target_customer_types,limits,features,current_version_id
         from subscription_plans where id=$1 for update`,[planId]);
    const plan=planResult.rows[0];
    if(!plan) throw new Error("PLAN_NOT_FOUND");
    if(plan.current_version_id) { await client.query("commit"); return {id:plan.current_version_id,alreadyPublished:true}; }
    const entitlements=await client.query(
      `select feature_key,enabled,quantity from commercial_plan_entitlements where plan_id=$1 order by feature_key`,
      [planId]);
    const snapshot:PlanSnapshot={
      code:String(plan.code),name:String(plan.name),description:plan.description==null?null:String(plan.description),
      priceMinor:String(plan.price_minor),currency:String(plan.currency||"KES").toUpperCase(),
      billingInterval:plan.billing_interval,intervalCount:Number(plan.interval_count||1),
      trialDays:Number(plan.trial_days||0),targetCustomerTypes:plan.target_customer_types||[],
      limits:plan.limits||{},features:plan.features||{},
      entitlements:entitlements.rows.map((row:any)=>({featureKey:String(row.feature_key),enabled:Boolean(row.enabled),quantity:row.quantity==null?null:String(row.quantity)})),
    };
    const serialized=JSON.stringify(snapshot);
    const digest=crypto.createHash("sha256").update(serialized).digest("hex");
    const inserted=await client.query(
      `insert into commercial_plan_versions
        (plan_id,version_number,snapshot,change_reason,status,created_by,approved_by,approved_at,published_at,published_by,snapshot_sha256)
       values($1,1,$2::jsonb,'Initial immutable plan snapshot approved during independent plan activation','published',$3,$4,now(),now(),$4,$5)
       returning id`,
      [planId,serialized,createdBy,approvedBy,digest]);
    await client.query(`update subscription_plans set current_version_id=$2 where id=$1`,[planId,inserted.rows[0].id]);
    await client.query(`update subscriptions set plan_version_id=$2 where plan_id=$1 and plan_version_id is null`,[planId,inserted.rows[0].id]);
    await client.query(
      `insert into commercial_audit_events(actor_user_id,action,resource_type,resource_id,after_state)
       values($1,'plan_version.initial_published','plan_version',$2,$3::jsonb)`,
      [approvedBy,inserted.rows[0].id,JSON.stringify({planId,versionNumber:1,snapshotSha256:digest})]);
    await client.query("commit");
    return {id:inserted.rows[0].id,alreadyPublished:false};
  } catch(error) { await client.query("rollback").catch(()=>undefined); throw error; }
  finally { client.release(); }
}

export async function createPlanVersion(input: {
  planId: string; createdBy: string; changeReason: string;
  changes?: Partial<PlanSnapshot>;
}) {
  const pool=getPostgresPool();
  const client=await pool.connect();
  try {
    await client.query("begin");
    const planResult=await client.query(
      `select id,code,name,description,price_minor,currency,billing_interval,interval_count,
              trial_days,target_customer_types,limits,features,active,created_by,activated_by,current_version_id
         from subscription_plans where id=$1 for update`,[input.planId]);
    const plan=planResult.rows[0];
    if(!plan) throw new Error("PLAN_NOT_FOUND");
    const entitlements=await client.query(
      `select feature_key,enabled,quantity from commercial_plan_entitlements where plan_id=$1 order by feature_key`,
      [input.planId]);
    const base:PlanSnapshot={
      code:String(plan.code),name:String(plan.name),description:plan.description==null?null:String(plan.description),
      priceMinor:String(plan.price_minor),currency:String(plan.currency||"KES").toUpperCase(),
      billingInterval:plan.billing_interval,intervalCount:Number(plan.interval_count||1),
      trialDays:Number(plan.trial_days||0),targetCustomerTypes:plan.target_customer_types||[],
      limits:plan.limits||{},features:plan.features||{},
      entitlements:entitlements.rows.map((row:any)=>({featureKey:String(row.feature_key),enabled:Boolean(row.enabled),quantity:row.quantity==null?null:String(row.quantity)})),
    };
    const snapshot={...base,...(input.changes||{})};
    // A plan code is a stable identifier and cannot be renamed through pricing revisions.
    snapshot.code=base.code;
    if(!plan.current_version_id) {
      const existingSubscribers=await client.query(`select count(*)::int as total from subscriptions where plan_id=$1`,[input.planId]);
      if(Number(existingSubscribers.rows[0].total)>0) {
        if(!plan.activated_by || String(plan.activated_by)===String(plan.created_by)) {
          throw new Error("LEGACY_SUBSCRIBER_VERSION_BASELINE_REQUIRES_INDEPENDENT_APPROVAL");
        }
        const baselineJson=JSON.stringify(base);
        const baselineHash=crypto.createHash("sha256").update(baselineJson).digest("hex");
        const baseline=await client.query(
          `insert into commercial_plan_versions
            (plan_id,version_number,snapshot,change_reason,status,created_by,approved_by,approved_at,published_at,published_by,snapshot_sha256)
           values($1,1,$2::jsonb,'Legacy subscription baseline captured before first managed plan revision','published',$3,$4,now(),now(),$4,$5)
           returning id`,
          [input.planId,baselineJson,plan.created_by,plan.activated_by,baselineHash]);
        await client.query(`update subscription_plans set current_version_id=$2 where id=$1`,[input.planId,baseline.rows[0].id]);
        await client.query(
          `update subscriptions set plan_version_id=$2 where plan_id=$1 and plan_version_id is null`,
          [input.planId,baseline.rows[0].id]);
      }
    }
    const versionResult=await client.query(
      `select coalesce(max(version_number),0)::int+1 as next_version from commercial_plan_versions where plan_id=$1`,
      [input.planId]);
    const versionNumber=Number(versionResult.rows[0].next_version);
    const serialized=JSON.stringify(snapshot);
    const digest=crypto.createHash("sha256").update(serialized).digest("hex");
    const inserted=await client.query(
      `insert into commercial_plan_versions(plan_id,version_number,snapshot,change_reason,status,created_by,snapshot_sha256)
       values($1,$2,$3::jsonb,$4,'draft',$5,$6) returning *`,
      [input.planId,versionNumber,serialized,input.changeReason,input.createdBy,digest]);
    await client.query("commit");
    return inserted.rows[0];
  } catch(error) { await client.query("rollback").catch(()=>undefined); throw error; }
  finally { client.release(); }
}

export async function publishPlanVersion(versionId:string, actorId?:string) {
  const pool=getPostgresPool();
  const client=await pool.connect();
  try {
    await client.query("begin");
    const found=await client.query(
      `select * from commercial_plan_versions where id=$1 for update`,[versionId]);
    const version=found.rows[0];
    if(!version) throw new Error("PLAN_VERSION_NOT_FOUND");
    if(!["approved","scheduled"].includes(version.status)) throw new Error("PLAN_VERSION_NOT_APPROVED");
    if(version.status==="scheduled" && version.scheduled_for && new Date(version.scheduled_for).getTime()>Date.now()) {
      throw new Error("PLAN_VERSION_NOT_DUE");
    }
    const publisherId=actorId||version.approved_by;
    if(!publisherId) throw new Error("PLAN_VERSION_PUBLISHER_REQUIRED");
    const snapshot=version.snapshot as PlanSnapshot;
    if(!snapshot || snapshot.code==null || !/^[A-Z]{3}$/.test(String(snapshot.currency).toUpperCase()) ||
       !["monthly","yearly","one_time"].includes(snapshot.billingInterval) ||
       !/^\d+$/.test(String(snapshot.priceMinor)) || BigInt(snapshot.priceMinor)<0n) {
      throw new Error("PLAN_VERSION_SNAPSHOT_INVALID");
    }
    const plan=await client.query(`select id,current_version_id from subscription_plans where id=$1 for update`,[version.plan_id]);
    if(!plan.rows[0]) throw new Error("PLAN_NOT_FOUND");
    if(plan.rows[0].current_version_id) {
      await client.query(
        `update commercial_plan_versions set status='superseded',superseded_at=now()
          where id=$1 and status='published'`,[plan.rows[0].current_version_id]);
    }
    await client.query(
      `update subscription_plans set name=$2,description=$3,price_minor=$4,currency=$5,
         billing_interval=$6,interval_count=$7,trial_days=$8,target_customer_types=$9,
         limits=$10::jsonb,features=$11::jsonb,current_version_id=$12,updated_at=now()
       where id=$1`,
      [version.plan_id,snapshot.name,snapshot.description,snapshot.priceMinor,
       snapshot.currency.toUpperCase(),snapshot.billingInterval,snapshot.intervalCount,
       snapshot.trialDays,snapshot.targetCustomerTypes,JSON.stringify(snapshot.limits),
       JSON.stringify(snapshot.features),version.id]);
    await client.query(`delete from commercial_plan_entitlements where plan_id=$1`,[version.plan_id]);
    for(const item of snapshot.entitlements||[]) {
      await client.query(
        `insert into commercial_plan_entitlements(plan_id,feature_key,enabled,quantity)
         values($1,$2,$3,$4)`,
        [version.plan_id,item.featureKey,item.enabled,item.quantity]);
    }
    await client.query(
      `update commercial_plan_versions set status='published',published_at=now(),published_by=$2
        where id=$1`,[version.id,publisherId]);
    await client.query(
      `insert into commercial_audit_events(actor_user_id,action,resource_type,resource_id,after_state)
       values($1,'plan_version.published','plan_version',$2,$3::jsonb)`,
      [publisherId,version.id,JSON.stringify({planId:version.plan_id,versionNumber:version.version_number,snapshotSha256:version.snapshot_sha256})]);
    await client.query("commit");
    return {id:version.id,planId:version.plan_id,versionNumber:version.version_number,status:"published"};
  } catch(error) { await client.query("rollback").catch(()=>undefined); throw error; }
  finally { client.release(); }
}

export async function publishDuePlanVersions(limit=50) {
  const pool=getPostgresPool();
  const due=await pool.query(
    `select id from commercial_plan_versions
      where status='scheduled' and scheduled_for<=now()
      order by scheduled_for asc limit $1`,[Math.min(Math.max(Math.trunc(limit),1),200)]);
  const result={scanned:due.rows.length,published:0,failed:[] as Array<{id:string;code:string}>};
  for(const row of due.rows) {
    try { await publishPlanVersion(String(row.id)); result.published+=1; }
    catch(error) { result.failed.push({id:String(row.id),code:error instanceof Error?error.message:"UNKNOWN"}); }
  }
  return result;
}
