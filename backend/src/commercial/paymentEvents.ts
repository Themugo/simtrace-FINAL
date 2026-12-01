import crypto from "node:crypto";
import { getPostgresPool } from "../db/postgres.js";
import { encryptWebhookEvidence } from "./providers.js";
import { validateProviderPaymentFacts } from "./paymentFacts.js";

export type ProviderEventInput = {
  provider: "mpesa" | "stripe" | "bank";
  environment: "sandbox" | "production";
  providerEventId: string;
  eventType: string;
  rawPayload: Buffer;
  redactedPayload: Record<string, unknown>;
  signaturePresent: boolean;
  signatureVerified: boolean;
  paymentAttemptId: string;
  outcome: "succeeded" | "failed" | "pending";
  providerTransactionId?: string | null;
  providerReference?: string | null;
  /** Exact provider-reported amount in the invoice currency's minor unit. Required for success. */
  providerAmountMinor?: bigint | null;
  /** ISO currency reported by the provider. Required for success. */
  providerCurrency?: string | null;
};

export async function persistAndApplyProviderEvent(input: ProviderEventInput) {
  const pool = getPostgresPool();
  const client = await pool.connect();
  const payloadHash = crypto.createHash("sha256").update(input.rawPayload).digest("hex");
  const encrypted = encryptWebhookEvidence(input.rawPayload);
  try {
    await client.query("begin");
    const inserted = await client.query(
      `insert into commercial_provider_webhook_inbox
        (provider,environment,provider_event_id,event_type,payload_hash,payload_redacted,
         signature_present,signature_verified,processing_status,payment_attempt_id,
         payload_ciphertext,payload_nonce,payload_auth_tag)
       values($1,$2,$3,$4,$5,$6::jsonb,$7,$8,$9,$10,$11,$12,$13)
       on conflict(provider,environment,provider_event_id) do nothing
       returning id`,
      [input.provider,input.environment,input.providerEventId,input.eventType,payloadHash,
       JSON.stringify(input.redactedPayload),input.signaturePresent,input.signatureVerified,
       input.signatureVerified ? "verified" : "rejected",input.paymentAttemptId,
       encrypted.ciphertext,encrypted.nonce,encrypted.tag],
    );
    if (!inserted.rows[0]) {
      const prior = await client.query(
        `select processing_status,payload_hash from commercial_provider_webhook_inbox
          where provider=$1 and environment=$2 and provider_event_id=$3 for update`,
        [input.provider,input.environment,input.providerEventId],
      );
      if (prior.rows[0]?.payload_hash !== payloadHash) {
        await client.query(
          `update commercial_provider_webhook_inbox set processing_status='rejected',
             failure_code='EVENT_ID_PAYLOAD_CONFLICT'
           where provider=$1 and environment=$2 and provider_event_id=$3`,
          [input.provider,input.environment,input.providerEventId],
        );
        await client.query("commit");
        return { duplicate: true, conflict: true, status: "rejected" };
      }
      await client.query("commit");
      return { duplicate: true, conflict: false, status: prior.rows[0]?.processing_status || "received" };
    }
    if (!input.signatureVerified) {
      await client.query(
        `update commercial_provider_webhook_inbox set processing_status='rejected',failure_code='VERIFICATION_FAILED' where id=$1`,
        [inserted.rows[0].id],
      );
      await client.query("commit");
      return { duplicate: false, conflict: false, status: "rejected" };
    }

    const attemptResult = await client.query(
      `select id,organization_id,invoice_id,amount_minor,currency,status,provider,provider_reference
         from commercial_payment_attempts where id=$1 for update`,
      [input.paymentAttemptId],
    );
    const attempt = attemptResult.rows[0];
    if (!attempt || attempt.provider !== input.provider) {
      await client.query(
        `update commercial_provider_webhook_inbox set processing_status='rejected',failure_code='PAYMENT_ATTEMPT_NOT_FOUND' where id=$1`,
        [inserted.rows[0].id],
      );
      await client.query("commit");
      return { duplicate: false, conflict: false, status: "rejected" };
    }

    const providerFacts = validateProviderPaymentFacts({
      outcome: input.outcome,
      expectedAmountMinor: BigInt(attempt.amount_minor),
      expectedCurrency: String(attempt.currency),
      providerAmountMinor: input.providerAmountMinor,
      providerCurrency: input.providerCurrency,
      providerTransactionId: input.providerTransactionId,
    });
    if (!providerFacts.valid) {
      await client.query(
        `update commercial_provider_webhook_inbox set processing_status='rejected',failure_code=$2 where id=$1`,
        [inserted.rows[0].id, providerFacts.code],
      );
      await client.query("commit");
      return { duplicate: false, conflict: false, status: "rejected", applied: false, failureCode: providerFacts.code };
    }

    await client.query(
      `insert into commercial_payment_events(payment_attempt_id,provider,provider_event_id,event_type,verified,payload_hash)
       values($1,$2,$3,$4,true,$5) on conflict(provider,provider_event_id) do nothing`,
      [attempt.id,input.provider,input.providerEventId,input.eventType,payloadHash],
    );

    let applied = false;
    if (input.outcome === "succeeded" && attempt.status !== "succeeded") {
      const invoice = await client.query(
        `select id,organization_id,subscription_id,plan_version_id,total_minor,amount_paid_minor,credited_minor,currency,status,
                billing_snapshot,period_start,period_end
           from commercial_invoices where id=$1 and organization_id=$2 for update`,
        [attempt.invoice_id,attempt.organization_id],
      );
      if (!invoice.rows[0]) throw new Error("PAYMENT_INVOICE_NOT_FOUND");
      if (invoice.rows[0].currency !== attempt.currency) throw new Error("PAYMENT_CURRENCY_MISMATCH");
      const due = BigInt(invoice.rows[0].total_minor) - BigInt(invoice.rows[0].amount_paid_minor) - BigInt(invoice.rows[0].credited_minor);
      const amount = BigInt(attempt.amount_minor);
      if (amount <= 0n || amount > due) throw new Error("PAYMENT_AMOUNT_EXCEEDS_INVOICE_BALANCE");
      const updatedAttempt = await client.query(
        `update commercial_payment_attempts
            set status='succeeded',provider_transaction_id=coalesce($2,provider_transaction_id),
                provider_reference=coalesce($3,provider_reference),updated_at=now()
          where id=$1 and status in ('initiated','pending','failed') returning id`,
        [attempt.id,input.providerTransactionId || null,input.providerReference || null],
      );
      if (updatedAttempt.rows[0]) {
        const paid = BigInt(invoice.rows[0].amount_paid_minor) + amount;
        const total = BigInt(invoice.rows[0].total_minor) - BigInt(invoice.rows[0].credited_minor);
        await client.query(
          `update commercial_invoices set amount_paid_minor=$2,
             status=case when $2::bigint >= $3::bigint then 'paid' else 'partially_paid' end,
             paid_at=case when $2::bigint >= $3::bigint then coalesce(paid_at,now()) else paid_at end,
             updated_at=now() where id=$1`,
          [invoice.rows[0].id,paid.toString(),total.toString()],
        );
        const fullyPaid=paid>=total;
        if(fullyPaid) {
          await client.query(
            `update commercial_dunning_attempts set status='cancelled',completed_at=now(),updated_at=now()
              where invoice_id=$1 and status in ('scheduled','initiated')`,
            [invoice.rows[0].id],
          );
          const snapshot=invoice.rows[0].billing_snapshot||{};
          const subscriptionId=invoice.rows[0].subscription_id;
          if(subscriptionId) {
            const subscription=await client.query(
              `select id,plan_id,status,current_period_start,current_period_end
                 from subscriptions where id=$1 and organization_id=$2 for update`,
              [subscriptionId,attempt.organization_id],
            );
            if(subscription.rows[0]) {
              await client.query(
                `update subscriptions set plan_id=$2,plan_version_id=$3,status='active',billing_interval=$4,
                   current_period_start=coalesce($5,current_period_start),current_period_end=$6,updated_at=now()
                 where id=$1 and organization_id=$7`,
                [subscriptionId,snapshot.planId,invoice.rows[0].plan_version_id||null,snapshot.billingInterval||"monthly",
                 invoice.rows[0].period_start,invoice.rows[0].period_end,attempt.organization_id],
              );
              await client.query(
                `update license_entitlements set enabled=false,quantity=null,source='subscription_plan_replaced'
                  where organization_id=$1`,
                [attempt.organization_id],
              );
              if(invoice.rows[0].plan_version_id) {
                const version=await client.query(
                  `select snapshot from commercial_plan_versions where id=$1 and plan_id=$2`,
                  [invoice.rows[0].plan_version_id,snapshot.planId],
                );
                const pinnedEntitlements=version.rows[0]?.snapshot?.entitlements||[];
                for(const entitlement of pinnedEntitlements) {
                  await client.query(
                    `insert into license_entitlements(organization_id,feature_key,enabled,quantity,source)
                     values($1,$2,$3,$4,'subscription_plan')
                     on conflict(organization_id,feature_key) do update
                       set enabled=excluded.enabled,quantity=excluded.quantity,source=excluded.source`,
                    [attempt.organization_id,entitlement.featureKey,Boolean(entitlement.enabled),entitlement.quantity??null],
                  );
                }
              } else {
                await client.query(
                  `insert into license_entitlements(organization_id,feature_key,enabled,quantity,source)
                   select $1,feature_key,enabled,quantity,'subscription_plan'
                     from commercial_plan_entitlements where plan_id=$2
                   on conflict(organization_id,feature_key) do update
                     set enabled=excluded.enabled,quantity=excluded.quantity,source=excluded.source`,
                  [attempt.organization_id,snapshot.planId],
                );
              }
              await client.query(
                `insert into commercial_subscription_events
                  (organization_id,subscription_id,event_type,actor_user_id,previous_state,new_state,idempotency_key)
                 values($1,$2,'provider_payment_activated',$3,$4::jsonb,$5::jsonb,$6)
                 on conflict(organization_id,idempotency_key) do nothing`,
                [attempt.organization_id,subscriptionId,null,
                 JSON.stringify(subscription.rows[0]),
                 JSON.stringify({planId:snapshot.planId,status:"active",periodStart:invoice.rows[0].period_start,periodEnd:invoice.rows[0].period_end}),
                 `payment:${input.provider}:${input.providerEventId}`],
              );
            } else {
              await client.query(
                `insert into commercial_audit_events(organization_id,action,resource_type,resource_id,after_state)
                 values($1,'subscription.activation_blocked','subscription',$2,$3::jsonb)`,
                [attempt.organization_id,subscriptionId,JSON.stringify({reason:"subscription_record_not_found",invoiceId:invoice.rows[0].id})],
              );
            }
          }
        }
        await client.query(
          `insert into commercial_audit_events(organization_id,action,resource_type,resource_id,after_state)
           values($1,'payment.provider_confirmed','payment_attempt',$2,$3::jsonb)`,
          [attempt.organization_id,attempt.id,JSON.stringify({
            provider:input.provider,providerEventId:input.providerEventId,
            providerTransactionId:input.providerTransactionId || null,
            amountMinor:amount.toString(),currency:attempt.currency,fullyPaid,
          })],
        );
        applied = true;
      }
    } else if (input.outcome === "failed" && attempt.status !== "succeeded") {
      await client.query(
        `update commercial_payment_attempts set status='failed',failure_code=$2,
           failure_message=$3,updated_at=now() where id=$1 and status in ('initiated','pending')`,
        [attempt.id,`${input.provider.toUpperCase()}_PAYMENT_FAILED`,input.eventType.slice(0,160)],
      );
      applied = true;
    } else if (input.outcome === "pending" && attempt.status === "initiated") {
      await client.query(`update commercial_payment_attempts set status='pending',updated_at=now() where id=$1`,[attempt.id]);
    }

    await client.query(
      `update commercial_provider_webhook_inbox set processing_status='processed',processed_at=now()
        where id=$1`,
      [inserted.rows[0].id],
    );
    await client.query("commit");
    return { duplicate: false, conflict: false, status: "processed", applied };
  } catch (error) {
    await client.query("rollback").catch(() => undefined);
    throw error;
  } finally {
    client.release();
  }
}
