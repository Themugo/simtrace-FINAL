import crypto from "node:crypto";
import { getPostgresPool } from "../db/postgres.js";
import { countFinanceRows } from "./financeMetrics.js";

export async function getCommercialFinanceSummary(input:{from:string;to:string;currency?:string}) {
  const pool=getPostgresPool();
  const params=[input.from,input.to,input.currency?.toUpperCase()||null];
  const [invoices,payments,refunds,reversals,credits,revenue,exceptions,mrr,dunning,byPlan]=await Promise.all([
    pool.query(
      `select currency,count(*)::int as invoice_count,
              coalesce(sum(subtotal_minor),0)::text as subtotal_minor,
              coalesce(sum(discount_minor),0)::text as discount_minor,
              coalesce(sum(tax_minor),0)::text as tax_invoiced_minor,
              coalesce(sum(total_minor),0)::text as total_invoiced_minor,
              coalesce(sum(amount_paid_minor),0)::text as amount_paid_minor,
              coalesce(sum(credited_minor),0)::text as credited_minor,
              coalesce(sum(total_minor-amount_paid_minor-credited_minor) filter(where status in ('issued','overdue','partially_paid')),0)::text as outstanding_minor,
              coalesce(sum(case when total_minor>0 then round(tax_minor::numeric*amount_paid_minor/total_minor) else 0 end),0)::text as estimated_tax_collected_minor
         from commercial_invoices
        where created_at >= $1::date and created_at < ($2::date+interval '1 day')
          and ($3::char(3) is null or currency=$3)
        group by currency order by currency`,params),
    pool.query(
      `select currency,provider,count(*)::int as attempt_count,
              count(*) filter(where status='succeeded')::int as succeeded_count,
              count(*) filter(where status='failed')::int as failed_count,
              coalesce(sum(amount_minor) filter(where status='succeeded'),0)::text as collected_minor
         from commercial_payment_attempts
        where created_at >= $1::date and created_at < ($2::date+interval '1 day')
          and ($3::char(3) is null or currency=$3)
        group by currency,provider order by currency,provider`,params),
    pool.query(
      `select currency,count(*)::int as refund_count,coalesce(sum(amount_minor),0)::text as refunded_minor
         from commercial_refunds where status='completed' and completed_at >= $1::date
          and completed_at < ($2::date+interval '1 day') and ($3::char(3) is null or currency=$3)
        group by currency order by currency`,params),
    pool.query(
      `select currency,count(*)::int as reversal_count,coalesce(sum(amount_minor),0)::text as reversed_minor
         from commercial_provider_reversal_requests where status='completed' and completed_at >= $1::date
          and completed_at < ($2::date+interval '1 day') and ($3::char(3) is null or currency=$3)
        group by currency order by currency`,params),
    pool.query(
      `select currency,count(*)::int as credit_note_count,coalesce(sum(amount_minor),0)::text as credited_minor
         from commercial_credit_notes where created_at >= $1::date and created_at < ($2::date+interval '1 day')
          and ($3::char(3) is null or currency=$3)
        group by currency order by currency`,params),
    pool.query(
      `select currency,entry_type,status,count(*)::int as entry_count,
              coalesce(sum(amount_minor),0)::text as amount_minor
         from commercial_revenue_entries where created_at >= $1::date
          and created_at < ($2::date+interval '1 day')
          and ($3::char(3) is null or currency=$3)
        group by currency,entry_type,status order by currency,entry_type,status`,params),
    pool.query(
      `select count(*)::int as open_exceptions,
              count(*) filter(where exception_type='amount_mismatch')::int as amount_mismatches,
              count(*) filter(where exception_type='currency_mismatch')::int as currency_mismatches
         from commercial_reconciliation_exceptions where created_at >= $1::date
          and created_at < ($2::date+interval '1 day')`,[input.from,input.to]),
    pool.query(
      `select coalesce(v.snapshot->>'currency',p.currency) as currency,
              round(sum(case when coalesce(v.snapshot->>'billingInterval',p.billing_interval)='monthly'
                               then coalesce((v.snapshot->>'priceMinor')::numeric,p.price_minor::numeric)/nullif(coalesce((v.snapshot->>'intervalCount')::int,p.interval_count),0)
                             when coalesce(v.snapshot->>'billingInterval',p.billing_interval)='yearly'
                               then coalesce((v.snapshot->>'priceMinor')::numeric,p.price_minor::numeric)/(12*nullif(coalesce((v.snapshot->>'intervalCount')::int,p.interval_count),0))
                             else 0 end))::text as mrr_minor,
              (round(sum(case when coalesce(v.snapshot->>'billingInterval',p.billing_interval)='monthly'
                                then coalesce((v.snapshot->>'priceMinor')::numeric,p.price_minor::numeric)/nullif(coalesce((v.snapshot->>'intervalCount')::int,p.interval_count),0)
                              when coalesce(v.snapshot->>'billingInterval',p.billing_interval)='yearly'
                                then coalesce((v.snapshot->>'priceMinor')::numeric,p.price_minor::numeric)/(12*nullif(coalesce((v.snapshot->>'intervalCount')::int,p.interval_count),0))
                              else 0 end))*12)::text as arr_minor
         from subscriptions s join subscription_plans p on p.id=s.plan_id
         left join commercial_plan_versions v on v.id=s.plan_version_id
        where s.status in ('active','trialing')
          and coalesce((v.snapshot->>'priceMinor')::numeric,p.price_minor::numeric,0)>0
          and ($1::char(3) is null or coalesce(v.snapshot->>'currency',p.currency)=$1)
        group by coalesce(v.snapshot->>'currency',p.currency)
        order by coalesce(v.snapshot->>'currency',p.currency)`,[input.currency?.toUpperCase()||null]),
    pool.query(
      `select i.currency,count(distinct i.id)::int as invoices_with_dunning,
              count(distinct d.id) filter(where d.status='succeeded')::int as reminders_accepted,
              count(distinct pa.id) filter(where pa.status='succeeded')::int as payments_after_dunning
         from commercial_invoices i
         left join commercial_dunning_attempts d on d.invoice_id=i.id
         left join commercial_payment_attempts pa on pa.invoice_id=i.id and pa.status='succeeded'
        where i.created_at >= $1::date and i.created_at < ($2::date+interval '1 day')
          and exists(select 1 from commercial_dunning_attempts x where x.invoice_id=i.id)
          and ($3::char(3) is null or i.currency=$3)
        group by i.currency`,params),
    pool.query(
      `select coalesce(i.billing_snapshot->>'planCode','unknown') as plan_code,i.currency,
              count(*)::int as invoice_count,coalesce(sum(i.total_minor),0)::text as invoiced_minor,
              coalesce(sum(i.amount_paid_minor),0)::text as paid_minor
         from commercial_invoices i
        where i.created_at >= $1::date and i.created_at < ($2::date+interval '1 day')
          and ($3::char(3) is null or i.currency=$3)
        group by coalesce(i.billing_snapshot->>'planCode','unknown'),i.currency
        order by i.currency,plan_code`,params),
  ]);
  const currencies=new Set<string>([
    ...invoices.rows.map((r:any)=>r.currency),...payments.rows.map((r:any)=>r.currency),
    ...refunds.rows.map((r:any)=>r.currency),...reversals.rows.map((r:any)=>r.currency),
    ...credits.rows.map((r:any)=>r.currency),...revenue.rows.map((r:any)=>r.currency),
    ...mrr.rows.map((r:any)=>r.currency),
  ]);
  const sum=(rows:any[],currency:string,field:string)=>rows.filter((r:any)=>r.currency===currency).reduce((total:bigint,r:any)=>total+BigInt(r[field]||0),0n);
  const count=(rows:any[],currency:string,field:string)=>rows.filter((r:any)=>r.currency===currency).reduce((total:number,r:any)=>total+Number(r[field]||0),0);
  const summaryByCurrency=[...currencies].sort().map(currency=>{
    const invoiced=sum(invoices.rows,currency,"total_invoiced_minor");
    const credited=sum(credits.rows,currency,"credited_minor");
    const collected=sum(payments.rows,currency,"collected_minor");
    const refunded=sum(refunds.rows,currency,"refunded_minor");
    const reversed=sum(reversals.rows,currency,"reversed_minor");
    const recognized=sum(revenue.rows.filter((r:any)=>r.entry_type==="recognized_revenue"&&r.status==="posted"),currency,"amount_minor");
    const recognizedReversals=sum(revenue.rows.filter((r:any)=>["refund","reversal"].includes(r.entry_type)&&r.status==="posted"),currency,"amount_minor");
    const recurring=mrr.rows.find((r:any)=>r.currency===currency);
    return {
      currency,grossInvoicedMinor:invoiced.toString(),netInvoicedAfterCreditNotesMinor:(invoiced-credited).toString(),
      discountsMinor:sum(invoices.rows,currency,"discount_minor"),
      outstandingMinor:sum(invoices.rows,currency,"outstanding_minor"),
      cashCollectedMinor:collected.toString(),refundsMinor:refunded.toString(),reversalsMinor:reversed.toString(),
      netCashCollectedMinor:(collected-refunded-reversed).toString(),
      taxInvoicedMinor:sum(invoices.rows,currency,"tax_invoiced_minor"),
      estimatedTaxCollectedMinor:sum(invoices.rows,currency,"estimated_tax_collected_minor"),
      recognizedRevenueMinor:recognized.toString(),netRecognizedRevenueMinor:(recognized-recognizedReversals).toString(),
      failedPaymentAttempts:count(payments.rows.filter((r:any)=>r.provider),currency,"failed_count"),
      invoiceCount:countFinanceRows(invoices.rows,currency,"invoice_count"),
      monthlyRecurringRevenueMinor:String(recurring?.mrr_minor||"0"),
      annualRecurringRevenueMinor:String(recurring?.arr_minor||"0"),
    };
  });
  return {
    period:{from:input.from,to:input.to,currency:input.currency?.toUpperCase()||null},
    summaryByCurrency,
    invoices:invoices.rows,payments:payments.rows,refunds:refunds.rows,reversals:reversals.rows,
    creditNotes:credits.rows,revenueRecognition:revenue.rows,reconciliation:exceptions.rows[0],
    recurringRevenue:mrr.rows,dunning:dunning.rows,revenueByPlan:byPlan.rows,
    providerFees:{status:"not_available",reason:"Provider fee fields and verified fee settlement sources are not present in the canonical ledger"},
    churn:{status:"not_calculated",reason:"A complete cancellation and reactivation event lifecycle is not yet certified"},
    customerLifetimeValue:{status:"not_calculated",reason:"No defensible cohort and contribution-margin definition has been approved"},
  };
}

type ExportRow={sourceType:string;sourceId:string;accountCode:string;debitMinor:bigint;creditMinor:bigint;currency:string;memo:string};
const account = (rows:any[],source:string,currency:string) => {
  const candidates=rows.filter(r=>r.source_account===source&&(!r.currency||String(r.currency).toUpperCase()===currency.toUpperCase()));
  const found=candidates.find(r=>String(r.currency||"").toUpperCase()===currency.toUpperCase())||candidates.find(r=>!r.currency);
  if(!found) throw new Error(`ACCOUNT_MAPPING_MISSING:${source}:${currency}`);
  return String(found.target_account);
};

export async function prepareCommercialAccountingExport(input:{
  from:string;to:string;currency?:string;provider:string;createdBy:string;
}) {
  const pool=getPostgresPool();
  const mappingResult=await pool.query(
    `select provider,source_account,target_account,currency from commercial_accounting_mappings
      where provider=$1 and active=true and approved_by is not null`,[input.provider]);
  const mappings=mappingResult.rows;
  const currencyFilter=input.currency?.toUpperCase()||null;
  const params=[input.from,input.to,currencyFilter];
  const [payments,refunds,credits,revenue]=await Promise.all([
    pool.query(
      `select id,amount_minor,currency,provider,provider_transaction_id
         from commercial_payment_attempts where status='succeeded'
          and updated_at >= $1::date and updated_at < ($2::date+interval '1 day')
          and ($3::char(3) is null or currency=$3)`,params),
    pool.query(
      `select id,amount_minor,currency,provider_transaction_reference
         from commercial_refunds where status='completed' and completed_at >= $1::date
          and completed_at < ($2::date+interval '1 day') and ($3::char(3) is null or currency=$3)`,params),
    pool.query(
      `select id,amount_minor,currency,credit_note_number
         from commercial_credit_notes where created_at >= $1::date
          and created_at < ($2::date+interval '1 day') and ($3::char(3) is null or currency=$3)`,params),
    pool.query(
      `select id,amount_minor,currency,entry_type,source_reference
         from commercial_revenue_entries where status='posted' and created_at >= $1::date
          and created_at < ($2::date+interval '1 day') and ($3::char(3) is null or currency=$3)`,params),
  ]);
  const rows:ExportRow[]=[];
  const pair=(sourceType:string,sourceId:string,amount:bigint,currency:string,debitCode:string,creditCode:string,memo:string)=>{
    if(amount<=0n) throw new Error("ACCOUNTING_EXPORT_NON_POSITIVE_AMOUNT");
    const debitAccount=account(mappings,debitCode,currency);
    const creditAccount=account(mappings,creditCode,currency);
    if(debitAccount===creditAccount) throw new Error(`ACCOUNTING_EXPORT_ACCOUNT_COLLISION:${debitCode}:${creditCode}`);
    rows.push({sourceType,sourceId,accountCode:debitAccount,debitMinor:amount,creditMinor:0n,currency,memo});
    rows.push({sourceType,sourceId,accountCode:creditAccount,debitMinor:0n,creditMinor:amount,currency,memo});
  };
  for(const r of payments.rows) pair("payment",String(r.id),BigInt(r.amount_minor),r.currency,"payment_clearing","accounts_receivable",`Verified ${r.provider} payment ${r.provider_transaction_id||""}`.trim());
  for(const r of refunds.rows) pair("refund",String(r.id),BigInt(r.amount_minor),r.currency,"customer_refunds","payment_clearing",`Completed refund ${r.provider_transaction_reference||""}`.trim());
  for(const r of credits.rows) pair("credit_note",String(r.id),BigInt(r.amount_minor),r.currency,"sales_returns","accounts_receivable",`Issued credit note ${r.credit_note_number}`);
  for(const r of revenue.rows) {
    const amount=BigInt(r.amount_minor);
    if(r.entry_type==="deferred_revenue") pair("deferred_revenue",String(r.id),amount,r.currency,"accounts_receivable","deferred_revenue",`Posted deferred revenue ${r.source_reference}`);
    else if(r.entry_type==="recognized_revenue") pair("revenue_recognition",String(r.id),amount,r.currency,"deferred_revenue","subscription_revenue",`Posted revenue ${r.source_reference}`);
    else if(r.entry_type==="refund"||r.entry_type==="reversal") pair("revenue_reversal",String(r.id),amount,r.currency,"subscription_revenue","deferred_revenue",`Posted revenue ${r.entry_type} ${r.source_reference}`);
    else if(r.entry_type==="adjustment") throw new Error(`ACCOUNTING_ADJUSTMENT_REQUIRES_REVIEW:${r.id}`);
  }
  if(!rows.length) throw new Error("ACCOUNTING_EXPORT_NO_POSTED_TRANSACTIONS");
  const balances=new Map<string,{debit:bigint;credit:bigint}>();
  for(const row of rows) {
    const current=balances.get(row.currency)||{debit:0n,credit:0n};
    current.debit+=row.debitMinor;current.credit+=row.creditMinor;balances.set(row.currency,current);
  }
  for(const [currency,balance] of balances) if(balance.debit!==balance.credit) throw new Error(`ACCOUNTING_EXPORT_UNBALANCED:${currency}`);
  const canonical=rows.map(r=>[r.sourceType,r.sourceId,r.accountCode,r.debitMinor.toString(),r.creditMinor.toString(),r.currency,r.memo].join("|")).join("\n");
  const hash=crypto.createHash("sha256").update(`${input.provider}|${input.from}|${input.to}|${canonical}`).digest("hex");
  const client=await pool.connect();
  try {
    await client.query("begin");
    const header=await client.query(
      `insert into commercial_accounting_exports(provider,period_start,period_end,status,currency,export_hash,row_count,created_by)
       values($1,$2,$3,'prepared',$4,$5,$6,$7) on conflict(export_hash) do nothing returning *`,
      [input.provider,input.from,input.to,currencyFilter,hash,rows.length,input.createdBy]);
    if(!header.rows[0]) {
      const prior=await client.query(`select * from commercial_accounting_exports where export_hash=$1`,[hash]);
      await client.query("commit");
      return {export:prior.rows[0],alreadyPrepared:true};
    }
    for(const row of rows) {
      await client.query(
        `insert into commercial_accounting_export_rows(export_id,source_type,source_id,account_code,debit_minor,credit_minor,currency,memo)
         values($1,$2,$3,$4,$5,$6,$7,$8)`,
        [header.rows[0].id,row.sourceType,row.sourceId,row.accountCode,row.debitMinor.toString(),row.creditMinor.toString(),row.currency,row.memo]);
    }
    await client.query("commit");
    return {export:header.rows[0],alreadyPrepared:false};
  } catch(error) { await client.query("rollback").catch(()=>undefined); throw error; }
  finally { client.release(); }
}
