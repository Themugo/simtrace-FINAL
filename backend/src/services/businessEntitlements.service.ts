import { Types } from "mongoose";
import { getPostgresPool } from "../db/postgres.js";
import { BusinessOrganizationMapping } from "../models/businessCommercial.model.js";
import { AppError } from "../utils/AppError.js";

export async function resolveBusinessEntitlement(partnerId: string, featureKey: string) {
  if (!Types.ObjectId.isValid(partnerId)) throw AppError.badRequest("Invalid business organization");
  const mapping: any = await BusinessOrganizationMapping.findOne({ partnerId, status: "active", verificationStatus: "verified" }).lean();
  if (!mapping) throw new AppError("Verified commercial organization mapping is required", 403, "BUSINESS_COMMERCIAL_MAPPING_REQUIRED");
  const pool = getPostgresPool();
  const { rows } = await pool.query(
    `select s.id subscription_id,s.status subscription_status,s.current_period_start,s.current_period_end,
            p.id plan_id,p.code plan_code,p.name plan_name,p.limits,
            coalesce(le.enabled,pe.enabled,false) feature_enabled,
            coalesce(le.quantity,pe.quantity,nullif(p.limits->>$2,'')::bigint) feature_quantity
       from subscriptions s join subscription_plans p on p.id=s.plan_id
       left join license_entitlements le on le.organization_id=s.organization_id and le.feature_key=$2
       left join commercial_plan_entitlements pe on pe.plan_id=p.id and pe.feature_key=$2
      where s.organization_id=$1 and s.status in ('trialing','active','past_due')
        and (s.current_period_end is null or s.current_period_end > now())
      order by s.created_at desc limit 1`,
    [mapping.commercialOrganizationId, featureKey]
  );
  const row = rows[0];
  if (!row || !["trialing","active"].includes(row.subscription_status)) throw new AppError("An active business subscription is required", 403, "BUSINESS_SUBSCRIPTION_INACTIVE");
  if (row.feature_enabled !== true) throw new AppError(`Subscription does not include ${featureKey}`, 403, "BUSINESS_FEATURE_NOT_ENTITLED");
  return { mapping, subscription: row };
}

export async function consumeBusinessEntitlement(input: {
  partnerId: string; featureKey: string; operation: "internal_verification"|"external_verification"|"report_generation";
  actorUserId: string; resourceReference: string; idempotencyKey: string; branchId?: string; providerReference?: string;
}) {
  const { mapping, subscription } = await resolveBusinessEntitlement(input.partnerId, input.featureKey);
  const pool = getPostgresPool();
  const client = await pool.connect();
  try {
    await client.query("begin");
    await client.query("select pg_advisory_xact_lock(hashtext($1))", [String(mapping.commercialOrganizationId)]);
    const existing = await client.query(
      `select id,outcome from business_inspection_usage_ledger where commercial_organization_id=$1 and idempotency_key=$2`,
      [mapping.commercialOrganizationId,input.idempotencyKey]
    );
    if (existing.rows[0]) { await client.query("commit"); return { duplicate: true, ledger: existing.rows[0], subscription }; }
    const quantity = subscription.feature_quantity == null ? null : Number(subscription.feature_quantity);
    if (quantity !== null) {
      const used = await client.query(
        `select coalesce(sum(units),0)::bigint used from business_inspection_usage_ledger
          where commercial_organization_id=$1 and billing_period_start is not distinct from $2::timestamptz
            and billing_period_end is not distinct from $3::timestamptz and outcome='consumed'`,
        [mapping.commercialOrganizationId,subscription.current_period_start,subscription.current_period_end]
      );
      if (Number(used.rows[0].used) + 1 > quantity) throw new AppError("Business subscription allowance exhausted", 429, "BUSINESS_ALLOWANCE_EXHAUSTED");
    }
    const inserted = await client.query(
      `insert into business_inspection_usage_ledger
       (commercial_organization_id,subscription_id,billing_period_start,billing_period_end,institutional_organization_id,branch_id,actor_user_id,operation,resource_reference,provider_reference,idempotency_key,units,outcome,settled_at)
       values($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,1,'consumed',now()) returning id,outcome`,
      [mapping.commercialOrganizationId,subscription.subscription_id,subscription.current_period_start,subscription.current_period_end,input.partnerId,input.branchId||null,input.actorUserId,input.operation,input.resourceReference,input.providerReference||null,input.idempotencyKey]
    );
    await client.query("commit");
    return { duplicate: false, ledger: inserted.rows[0], subscription };
  } catch (error) { await client.query("rollback"); throw error; }
  finally { client.release(); }
}
