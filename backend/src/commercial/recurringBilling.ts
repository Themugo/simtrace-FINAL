import crypto from "node:crypto";
import { getPostgresPool } from "../db/postgres.js";
import { calculateNextBillingPeriodEnd } from "./billingPeriod.js";

type RenewalResult = {
  scanned: number;
  invoicesCreated: number;
  alreadyInvoiced: number;
  blockedByTax: number;
  subscriptionsMarkedPastDue: number;
  errors: Array<{ subscriptionId: string; code: string }>;
};



/**
 * Creates renewal invoices only. It never initiates a payment, marks a payment
 * successful, advances a paid period, or grants entitlements.
 * Run from a single controlled scheduler/cron deployment.
 */
export async function runCommercialRenewalSweep(lookaheadDays = 3): Promise<RenewalResult> {
  const pool = getPostgresPool();
  const result: RenewalResult = {
    scanned: 0, invoicesCreated: 0, alreadyInvoiced: 0,
    blockedByTax: 0, subscriptionsMarkedPastDue: 0, errors: [],
  };
  const lookahead = Math.min(Math.max(Math.trunc(lookaheadDays), 0), 14);
  const candidates = await pool.query(
    `select s.id as subscription_id
       from subscriptions s
       join subscription_plans p on p.id=s.plan_id
       left join commercial_plan_versions v on v.id=s.plan_version_id
      where s.status in ('active','trialing')
        and s.current_period_end is not null
        and s.current_period_end <= now() + ($1::int * interval '1 day')
        and coalesce((v.snapshot->>'priceMinor')::bigint,p.price_minor,0) > 0
        and coalesce(v.snapshot->>'billingInterval',p.billing_interval,s.billing_interval) in ('monthly','yearly')
      order by s.current_period_end asc
      limit 500`,
    [lookahead],
  );
  result.scanned = candidates.rows.length;

  for (const candidate of candidates.rows) {
    const client = await pool.connect();
    try {
      await client.query("begin");
      const locked = await client.query(
        `select s.id,s.organization_id,s.status,s.plan_id,s.quantity,s.billing_interval,
                s.current_period_start,s.current_period_end,s.grace_until,
                s.plan_version_id,
                p.code as current_plan_code,p.name as current_plan_name,p.price_minor as current_price_minor,p.currency as current_currency,
                p.billing_interval as current_plan_interval,p.interval_count as current_interval_count,
                v.snapshot as plan_snapshot
           from subscriptions s
           join subscription_plans p on p.id=s.plan_id
           left join commercial_plan_versions v on v.id=s.plan_version_id
          where s.id=$1
          for update of s`,
        [candidate.subscription_id],
      );
      const sub = locked.rows[0];
      if (!sub || !["active", "trialing"].includes(sub.status) || !sub.current_period_end) {
        await client.query("commit");
        continue;
      }
      const periodEnd = new Date(sub.current_period_end);
      const idempotencyKey = `renewal:${sub.id}:${periodEnd.toISOString()}`;
      const prior = await client.query(
        `select id from commercial_invoices where organization_id=$1 and idempotency_key=$2`,
        [sub.organization_id, idempotencyKey],
      );
      if (prior.rows[0]) {
        result.alreadyInvoiced += 1;
        await client.query("commit");
        continue;
      }

      const profile = await client.query(
        `select tax_treatment,address from commercial_billing_profiles where organization_id=$1`,
        [sub.organization_id],
      );
      const treatment = profile.rows[0]?.tax_treatment;
      const address = profile.rows[0]?.address || {};
      const country = String(address.country || "").toUpperCase();
      const region = String(address.region || "");
      if (!country || !treatment || treatment === "unverified") {
        result.blockedByTax += 1;
        await client.query("rollback");
        continue;
      }
      // Resolved before the tax-rule lookup, which filters by currency (previously used before
      // initialisation → ReferenceError on every renewal).
      const versionSnapshot=sub.plan_snapshot||{};
      const planCode=String(versionSnapshot.code||sub.current_plan_code);
      const planName=String(versionSnapshot.name||sub.current_plan_name);
      const currency=String(versionSnapshot.currency||sub.current_currency||"KES").toUpperCase();
      const taxRule = await client.query(
        `select id,tax_type,rate_basis_points,legal_reference
           from commercial_tax_rules
          where country=$1 and (region is null or region=$2)
            and (currency is null or currency=$3)
            and active=true and reviewed_by is not null
            and effective_from <= current_date
            and (effective_to is null or effective_to >= current_date)
          order by (region is not null) desc,(currency is not null) desc,effective_from desc
          limit 1`,
        [country, region, currency],
      );
      if (!taxRule.rows[0]) {
        result.blockedByTax += 1;
        await client.query("rollback");
        continue;
      }
      const rule = taxRule.rows[0];
      const expectedType = treatment === "taxable" ? ["vat", "gst", "sales_tax"] :
        treatment === "exempt" ? ["exempt"] :
        treatment === "zero_rated" ? ["zero_rated"] : ["non_taxable"];
      if (!expectedType.includes(rule.tax_type)) {
        result.blockedByTax += 1;
        await client.query("rollback");
        continue;
      }

      const unitMinor=BigInt(versionSnapshot.priceMinor??sub.current_price_minor);
      const quantity = BigInt(Math.max(1, Number(sub.quantity || 1)));
      const subtotal = unitMinor * quantity;
      const basisPoints = BigInt(rule.rate_basis_points);
      const taxMinor = (subtotal * basisPoints + 5000n) / 10000n;
      const total = subtotal + taxMinor;
      const invoiceNumber = `ST-${new Date().toISOString().slice(0,10).replace(/-/g,"")}-${crypto.randomBytes(5).toString("hex").toUpperCase()}`;
      const periodStart = sub.current_period_start ? new Date(sub.current_period_start) : new Date(periodEnd);
      const interval = String(versionSnapshot.billingInterval || sub.current_plan_interval || sub.billing_interval || "monthly");
      const count = Math.max(1, Number(versionSnapshot.intervalCount || sub.current_interval_count || 1));
      const nextPeriodEnd = calculateNextBillingPeriodEnd(periodEnd, interval as "monthly" | "yearly", count);
      const snapshot = {
        kind: "subscription_renewal",
        subscriptionId: sub.id,
        planId: sub.plan_id,
        planVersionId: sub.plan_version_id || null,
        planCode,
        billingInterval: interval,
        intervalCount: count,
        quantity: Number(quantity),
        tax: {
          ruleId: rule.id,
          taxType: rule.tax_type,
          rateBasisPoints: Number(rule.rate_basis_points),
          legalReference: rule.legal_reference || null,
          treatment,
          country,
        },
        nextPeriodEnd: nextPeriodEnd.toISOString(),
      };
      const invoice = await client.query(
        `insert into commercial_invoices
          (organization_id,subscription_id,plan_version_id,invoice_number,status,currency,period_start,period_end,
           subtotal_minor,tax_minor,total_minor,due_at,issued_at,created_by,billing_snapshot,idempotency_key)
         values($1,$2,$3,$4,'issued',$5,$6,$7,$8,$9,$10,$7,now(),null,$11::jsonb,$12)
         on conflict(organization_id,idempotency_key) where idempotency_key is not null do nothing
         returning id`,
        [sub.organization_id, sub.id, sub.plan_version_id || null, invoiceNumber, currency, periodStart, periodEnd,
          subtotal.toString(), taxMinor.toString(), total.toString(), JSON.stringify(snapshot), idempotencyKey],
      );
      if (!invoice.rows[0]) {
        result.alreadyInvoiced += 1;
        await client.query("commit");
        continue;
      }
      await client.query(
        `insert into commercial_invoice_items(invoice_id,description,quantity,unit_amount_minor,line_amount_minor,metadata)
         values($1,$2,$3,$4,$5,$6::jsonb)`,
        [invoice.rows[0].id, `${planName} subscription renewal`, Number(quantity),
          unitMinor.toString(), subtotal.toString(), JSON.stringify({ planCode, planVersionId: sub.plan_version_id || null })],
      );
      await client.query(
        `insert into commercial_subscription_events
          (organization_id,subscription_id,event_type,previous_state,new_state,idempotency_key)
         values($1,$2,'renewal_invoice_issued',$3::jsonb,$4::jsonb,$5)
         on conflict(organization_id,idempotency_key) do nothing`,
        [sub.organization_id, sub.id, JSON.stringify({ status: sub.status, currentPeriodEnd: periodEnd.toISOString() }),
          JSON.stringify({ invoiceId: invoice.rows[0].id, invoiceNumber, totalMinor: total.toString(), currency }),
          idempotencyKey],
      );
      await client.query(
        `insert into commercial_audit_events(organization_id,action,resource_type,resource_id,after_state)
         values($1,'subscription.renewal_invoice_issued','invoice',$2,$3::jsonb)`,
        [sub.organization_id, invoice.rows[0].id, JSON.stringify({ subscriptionId: sub.id, invoiceNumber, totalMinor: total.toString(), currency })],
      );
      result.invoicesCreated += 1;
      await client.query("commit");
    } catch (error) {
      await client.query("rollback").catch(() => undefined);
      result.errors.push({
        subscriptionId: String(candidate.subscription_id),
        code: error instanceof Error ? error.name : "UNKNOWN_ERROR",
      });
    } finally {
      client.release();
    }
  }

  // Expire time-bound support grants even if the customer never revisits the portal.
  await pool.query(
    `update commercial_support_access_requests
        set status='expired'
      where status in ('approved','active') and expires_at <= now()`,
  );

  // Mark expired paid periods as past_due, but never suspend or revoke entitlements
  // automatically. That requires an approved dunning policy and a separate release.
  const overdue = await pool.query(
    `with due as (
       select s.id,s.organization_id,s.status,s.current_period_end,
              coalesce((select grace_period_days from commercial_dunning_policies
                         where active=true and approved_by is not null
                         order by created_at desc limit 1),7) as grace_days
         from subscriptions s
        where s.status='active' and s.current_period_end < now()
          and exists (select 1 from commercial_invoices i
                       where i.subscription_id=s.id
                         and i.status in ('issued','overdue','partially_paid')
                         and i.period_end=s.current_period_end)
        for update of s
     )
     update subscriptions s
        set status='past_due',grace_until=now() + (due.grace_days * interval '1 day'),updated_at=now()
       from due
      where s.id=due.id
      returning s.id,s.organization_id,due.status,due.grace_days`,
  );
  for (const row of overdue.rows) {
    await pool.query(
      `insert into commercial_subscription_events
        (organization_id,subscription_id,event_type,previous_state,new_state,idempotency_key)
       values($1,$2,'subscription_past_due',$3::jsonb,$4::jsonb,$5)
       on conflict(organization_id,idempotency_key) do nothing`,
      [row.organization_id, row.id, JSON.stringify({ status: row.status }),
        JSON.stringify({ status: "past_due", graceDays: row.grace_days }),
        `past-due:${row.id}:${new Date().toISOString().slice(0,10)}`],
    );
    result.subscriptionsMarkedPastDue += 1;
  }
  return result;
}
