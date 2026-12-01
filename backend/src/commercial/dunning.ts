import { getPostgresPool } from "../db/postgres.js";
import { enqueueNotification } from "../services/notification.service.js";

export async function scheduleCommercialDunningAttempts(limit=250) {
  const pool=getPostgresPool();
  const candidates=await pool.query(
    `select i.id as invoice_id,i.organization_id,i.subscription_id,i.due_at,i.currency,
            p.retry_offsets_days,p.grace_period_days
       from commercial_invoices i
       join lateral (
         select retry_offsets_days,grace_period_days
           from commercial_dunning_policies
          where active=true and approved_by is not null
            and (currency is null or currency=i.currency)
          order by created_at desc limit 1
       ) p on true
      where i.status in ('issued','overdue','partially_paid')
        and i.subscription_id is not null
        and coalesce(i.billing_snapshot->>'billingInterval','monthly') <> 'one_time'
        and i.due_at is not null and i.due_at<=now()
      order by i.due_at asc limit $1`,
    [Math.min(Math.max(Math.trunc(limit),1),500)]);
  let scheduled=0;
  for(const row of candidates.rows) {
    const offsets=(row.retry_offsets_days||[]).map((x:any)=>Math.min(Math.max(Number(x)||0,0),180));
    for(let index=0;index<offsets.length;index++) {
      const attemptNumber=index+1;
      const scheduledFor=new Date(new Date(row.due_at).getTime()+offsets[index]*86400000);
      const key=`dunning:${row.invoice_id}:${attemptNumber}`;
      const inserted=await pool.query(
        `insert into commercial_dunning_attempts
          (organization_id,subscription_id,invoice_id,attempt_number,scheduled_for,status,idempotency_key)
         values($1,$2,$3,$4,$5,'scheduled',$6)
         on conflict(idempotency_key) do nothing returning id`,
        [row.organization_id,row.subscription_id,row.invoice_id,attemptNumber,scheduledFor,key]);
      if(inserted.rows[0]) scheduled++;
    }
  }
  return {invoicesScanned:candidates.rows.length,attemptsScheduled:scheduled};
}

export async function processCommercialDunningAttempts(batchSize=25) {
  const pool=getPostgresPool();
  const due=await pool.query(
    `select id from commercial_dunning_attempts
      where (status='scheduled' and scheduled_for<=now())
         or (status='initiated' and updated_at<=now()-interval '15 minutes')
      order by scheduled_for asc limit $1`,
    [Math.min(Math.max(Math.trunc(batchSize),1),100)]);
  const result={scanned:due.rows.length,notified:0,failed:0,cancelled:0};
  for(const candidate of due.rows) {
    const client=await pool.connect();
    let attempt:any;
    try {
      await client.query("begin");
      const claim=await client.query(
        `select d.*,i.invoice_number,i.status as invoice_status,
                i.total_minor-i.amount_paid_minor-i.credited_minor as due_minor,
                i.currency,p.billing_email
           from commercial_dunning_attempts d
           join commercial_invoices i on i.id=d.invoice_id
           left join commercial_billing_profiles p on p.organization_id=d.organization_id
          where d.id=$1 and ((d.status='scheduled' and d.scheduled_for<=now())
             or (d.status='initiated' and d.updated_at<=now()-interval '15 minutes'))
          for update of d skip locked`,
        [candidate.id]);
      if(!claim.rows[0]) { await client.query("commit"); continue; }
      attempt=claim.rows[0];
      if(BigInt(attempt.due_minor)<=0n || ["paid","credited","void"].includes(attempt.invoice_status)) {
        await client.query(`update commercial_dunning_attempts set status='cancelled',completed_at=now(),updated_at=now() where id=$1`,[attempt.id]);
        await client.query("commit"); result.cancelled++; continue;
      }
      await client.query(`update commercial_dunning_attempts set status='initiated',updated_at=now() where id=$1`,[attempt.id]);
      await client.query("commit");
    } catch(error) { await client.query("rollback").catch(()=>undefined); result.failed++; continue; }
    finally { client.release(); }

    try {
      const members=await pool.query(
        `select u.legacy_user_id from organization_memberships m
          join users u on u.id=m.user_id
         where m.organization_id=$1 and m.status='active' and u.legacy_user_id is not null`,
        [attempt.organization_id]);
      const billingContact=attempt.billing_email?await pool.query(
        `select legacy_user_id from users where lower(email)=lower($1) and legacy_user_id is not null limit 1`,
        [String(attempt.billing_email)]):{rows:[]};
      const recipients=[...new Set([
        ...members.rows.map((r:any)=>String(r.legacy_user_id)),
        ...billingContact.rows.map((r:any)=>String(r.legacy_user_id)),
      ])];
      const eventId=`commercial-dunning:${attempt.id}`;
      const notification=await enqueueNotification({
        eventType:"commercial.payment_recovery_reminder",source:"commercial.dunning",
        recipients,title:"SIMTRACE billing reminder",
        message:"An invoice needs your attention. Sign in to review the balance and available payment options.",
        organizationId:String(attempt.organization_id),resourceId:String(attempt.invoice_id),
        resourceUrl:"/profile",severity:"warning",idempotencyKey:eventId,
        payload:{invoiceId:String(attempt.invoice_id),attemptNumber:Number(attempt.attempt_number)},
      });
      if(!notification.accepted) throw new Error("NO_AUTHORIZED_NOTIFICATION_RECIPIENTS");
      await pool.query(
        `update commercial_dunning_attempts set status='succeeded',notification_event_id=$2,
           completed_at=now(),last_error=null,updated_at=now() where id=$1`,
        [attempt.id,notification.eventId||eventId]);
      result.notified++;
    } catch(error) {
      await pool.query(
        `update commercial_dunning_attempts set status='failed',last_error=$2,updated_at=now()
          where id=$1`,
        [attempt.id,String(error instanceof Error?error.message:"DUNNING_DELIVERY_FAILED").slice(0,200)]);
      result.failed++;
    }
  }
  return result;
}

export async function runCommercialDunningSweep() {
  const scheduled=await scheduleCommercialDunningAttempts();
  const processed=await processCommercialDunningAttempts();
  return {scheduled,processed};
}
