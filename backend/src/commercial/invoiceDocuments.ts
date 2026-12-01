import crypto from "node:crypto";
import { getPostgresPool } from "../db/postgres.js";
import { evidenceStorage } from "../services/deviceEvidenceStorage.service.js";
import { sendTransactionalEmailToAddress } from "../services/notificationProviders.service.js";
import { User } from "../../db/index.js";

const ascii = (value: unknown) => String(value ?? "")
  .normalize("NFKD").replace(/[\u0300-\u036f]/g,"")
  .replace(/[^\x20-\x7e]/g,"?").replace(/[()\\]/g,"\\$&").slice(0,150);
const minor = (value: unknown, currency: string) => {
  const amount=BigInt(String(value||0));
  const digits=["JPY","KRW"].includes(currency.toUpperCase())?0:2;
  const scale=10n**BigInt(digits);
  const whole=amount/scale;
  const fraction=(amount%scale).toString().padStart(digits,"0");
  return `${currency.toUpperCase()} ${whole.toString()}${digits?`.${fraction}`:""}`;
};

export function buildCommercialPdf(lines: string[]): Buffer {
  const visible=lines.slice(0,48);
  const commands=["BT","/F1 10 Tf","50 790 Td","14 TL"];
  visible.forEach((line,index)=>{
    if(index>0) commands.push("T*");
    commands.push(`(${ascii(line)}) Tj`);
  });
  commands.push("ET");
  const stream=commands.join("\n");
  const objects=[
    "<< /Type /Catalog /Pages 2 0 R >>",
    "<< /Type /Pages /Kids [3 0 R] /Count 1 >>",
    "<< /Type /Page /Parent 2 0 R /MediaBox [0 0 612 842] /Resources << /Font << /F1 4 0 R >> >> /Contents 5 0 R >>",
    "<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>",
    `<< /Length ${Buffer.byteLength(stream,"ascii")} >>\nstream\n${stream}\nendstream`,
  ];
  let pdf="%PDF-1.4\n";
  const offsets=[0];
  for(let i=0;i<objects.length;i++) {
    offsets.push(Buffer.byteLength(pdf,"ascii"));
    pdf+=`${i+1} 0 obj\n${objects[i]}\nendobj\n`;
  }
  const xref=Buffer.byteLength(pdf,"ascii");
  pdf+=`xref\n0 ${objects.length+1}\n0000000000 65535 f \n`;
  for(let i=1;i<offsets.length;i++) pdf+=`${String(offsets[i]).padStart(10,"0")} 00000 n \n`;
  pdf+=`trailer\n<< /Size ${objects.length+1} /Root 1 0 R >>\nstartxref\n${xref}\n%%EOF`;
  return Buffer.from(pdf,"ascii");
}

async function storePdf(input:{organizationId:string;documentId:string;documentType:"invoice"|"credit_note";relatedId:string;pdf:Buffer;actorId:string}) {
  const digest=crypto.createHash("sha256").update(input.pdf).digest("hex");
  const intent=await evidenceStorage.createPrivateDocumentUpload({
    ownerId:input.organizationId,namespace:"commercial-documents",objectId:input.documentId,
    mimeType:"application/pdf",sizeBytes:input.pdf.byteLength,
  });
  const upload=await fetch(intent.uploadUrl,{method:"PUT",headers:intent.requiredHeaders||{"Content-Type":"application/pdf"},body:input.pdf});
  if(!upload.ok) throw new Error(`COMMERCIAL_DOCUMENT_STORAGE_UPLOAD_FAILED_${upload.status}`);
  const client=await getPostgresPool().connect();
  try {
    await client.query("begin");
    const existing=await client.query(
      `select coalesce(max(document_version),0)::int as version from commercial_invoice_documents
        where organization_id=$1 and document_type=$2 and ${input.documentType==="invoice"?"invoice_id":"credit_note_id"}=$3`,
      [input.organizationId,input.documentType,input.relatedId]);
    const version=Number(existing.rows[0].version)+1;
    const inserted=await client.query(
      `insert into commercial_invoice_documents
        (organization_id,${input.documentType==="invoice"?"invoice_id":"credit_note_id"},document_type,document_version,storage_key,sha256,mime_type,byte_length,generated_by)
       values($1,$2,$3,$4,$5,$6,'application/pdf',$7,$8) returning *`,
      [input.organizationId,input.relatedId,input.documentType,version,intent.objectKey,digest,input.pdf.byteLength,input.actorId]);
    if(input.documentType==="invoice") {
      await client.query(
        `update commercial_invoices set pdf_storage_key=$2,pdf_sha256=$3,pdf_generated_at=now(),updated_at=now()
          where id=$1 and organization_id=$4`,
        [input.relatedId,intent.objectKey,digest,input.organizationId]);
    }
    await client.query(
      `insert into commercial_audit_events(organization_id,actor_user_id,action,resource_type,resource_id,after_state)
       values($1,$2,'financial_document.generated','financial_document',$3,$4::jsonb)`,
      [input.organizationId,input.actorId,inserted.rows[0].id,JSON.stringify({documentType:input.documentType,sha256:digest,byteLength:input.pdf.byteLength})]);
    await client.query("commit");
    return inserted.rows[0];
  } catch(error) {
    await client.query("rollback").catch(()=>undefined);
    await evidenceStorage.deletePrivateObject(intent.objectKey).catch(()=>undefined);
    throw error;
  } finally { client.release(); }
}

export async function generateInvoicePdf(organizationId:string,invoiceId:string,actorId:string) {
  const pool=getPostgresPool();
  const [invoiceResult,profileResult,itemsResult]=await Promise.all([
    pool.query(`select * from commercial_invoices where id=$1 and organization_id=$2`,[invoiceId,organizationId]),
    pool.query(`select legal_name,billing_email,address,tax_identifier,tax_treatment from commercial_billing_profiles where organization_id=$1`,[organizationId]),
    pool.query(`select description,quantity,unit_amount_minor,line_amount_minor from commercial_invoice_items where invoice_id=$1 order by id`,[invoiceId]),
  ]);
  const invoice=invoiceResult.rows[0];
  if(!invoice) throw new Error("INVOICE_NOT_FOUND");
  const profile=profileResult.rows[0]||{};
  const snapshot=invoice.billing_snapshot||{};
  const lines=[
    process.env.SIMTRACE_LEGAL_NAME||"SIMTRACE",
    "INVOICE",
    `Invoice number: ${invoice.invoice_number}`,
    `Issue date: ${invoice.issued_at?new Date(invoice.issued_at).toISOString().slice(0,10):"Not recorded"}`,
    `Due date: ${invoice.due_at?new Date(invoice.due_at).toISOString().slice(0,10):"Not recorded"}`,
    `Status: ${invoice.status}`,
    "",
    "BILL TO",
    profile.legal_name||"Customer",
    profile.billing_email||"",
    JSON.stringify(profile.address||{}).slice(0,140),
    profile.tax_identifier?`Customer tax reference: ${profile.tax_identifier}`:"",
    "",
    "DESCRIPTION | QTY | UNIT | LINE",
    ...itemsResult.rows.slice(0,25).map((item:any)=>`${item.description} | ${item.quantity} | ${minor(item.unit_amount_minor,invoice.currency)} | ${minor(item.line_amount_minor,invoice.currency)}`),
    "",
    `Subtotal: ${minor(invoice.subtotal_minor,invoice.currency)}`,
    `Discount: ${minor(invoice.discount_minor,invoice.currency)}`,
    `Tax: ${minor(invoice.tax_minor,invoice.currency)}`,
    `Total: ${minor(invoice.total_minor,invoice.currency)}`,
    `Paid: ${minor(invoice.amount_paid_minor,invoice.currency)}`,
    `Credited: ${minor(invoice.credited_minor,invoice.currency)}`,
    `Balance due: ${minor(BigInt(invoice.total_minor)-BigInt(invoice.amount_paid_minor)-BigInt(invoice.credited_minor),invoice.currency)}`,
    snapshot.tax?.legalReference?`Tax rule reference: ${snapshot.tax.legalReference}`:"",
    process.env.SIMTRACE_BUSINESS_ADDRESS?`Business address: ${process.env.SIMTRACE_BUSINESS_ADDRESS}`:"",
    process.env.SIMTRACE_TAX_ID?`Business tax reference: ${process.env.SIMTRACE_TAX_ID}`:"",
    "This document reflects the persisted SIMTRACE billing ledger.",
    "This internal PDF is not a statutory eTIMS tax invoice unless separately issued through an approved eTIMS integration.",
  ].filter(Boolean);
  const pdf=buildCommercialPdf(lines);
  return storePdf({organizationId,documentId:crypto.randomUUID(),documentType:"invoice",relatedId:invoiceId,pdf,actorId});
}

export async function generateCreditNotePdf(organizationId:string,creditNoteId:string,actorId:string) {
  const pool=getPostgresPool();
  const result=await pool.query(
    `select cn.*,i.invoice_number,p.legal_name,p.billing_email,p.address
       from commercial_credit_notes cn
       join commercial_invoices i on i.id=cn.invoice_id and i.organization_id=cn.organization_id
       left join commercial_billing_profiles p on p.organization_id=cn.organization_id
      where cn.id=$1 and cn.organization_id=$2`,[creditNoteId,organizationId]);
  const note=result.rows[0];
  if(!note) throw new Error("CREDIT_NOTE_NOT_FOUND");
  const pdf=buildCommercialPdf([
    process.env.SIMTRACE_LEGAL_NAME||"SIMTRACE","CREDIT NOTE",
    `Credit note number: ${note.credit_note_number}`,
    `Original invoice: ${note.invoice_number}`,
    `Issue date: ${new Date(note.created_at).toISOString().slice(0,10)}`,
    `Customer: ${note.legal_name||"Customer"}`,
    `Billing email: ${note.billing_email||""}`,
    `Reason: ${note.reason}`,
    `Amount credited: ${minor(note.amount_minor,note.currency)}`,
    "The original invoice remains preserved in the billing ledger.",
    "This internal PDF is not a statutory eTIMS credit note unless separately issued through an approved eTIMS integration.",
  ]);
  return storePdf({organizationId,documentId:crypto.randomUUID(),documentType:"credit_note",relatedId:creditNoteId,pdf,actorId});
}

export async function getPrivateDocumentStream(organizationId:string,documentId:string) {
  const {rows}=await getPostgresPool().query(
    `select id,document_type,storage_key,sha256,mime_type,byte_length
       from commercial_invoice_documents where id=$1 and organization_id=$2`,
    [documentId,organizationId]);
  if(!rows[0]) throw new Error("DOCUMENT_NOT_FOUND");
  return {document:rows[0],stream:await evidenceStorage.getPrivateObjectStream({objectKey:rows[0].storage_key})};
}

export async function queueInvoicePdfEmail(organizationId:string,invoiceId:string,actorId:string) {
  const pool=getPostgresPool();
  const [invoice,profile,document]=await Promise.all([
    pool.query(`select invoice_number from commercial_invoices where id=$1 and organization_id=$2`,[invoiceId,organizationId]),
    pool.query(`select billing_email from commercial_billing_profiles where organization_id=$1`,[organizationId]),
    pool.query(`select id from commercial_invoice_documents where invoice_id=$1 and organization_id=$2 order by document_version desc limit 1`,[invoiceId,organizationId]),
  ]);
  if(!invoice.rows[0]) throw new Error("INVOICE_NOT_FOUND");
  const email=String(profile.rows[0]?.billing_email||"").trim().toLowerCase();
  if(!email) throw new Error("BILLING_EMAIL_MISSING");
  const verified=await User.findOne({email,emailVerified:true}).select("_id").lean();
  if(!verified) throw new Error("BILLING_EMAIL_NOT_VERIFIED");
  if(!document.rows[0]) throw new Error("INVOICE_PDF_NOT_GENERATED");
  const idempotencyKey=`invoice-pdf:${document.rows[0].id}:${email}`;
  const inserted=await pool.query(
    `insert into commercial_document_deliveries(organization_id,document_id,recipient_email,status,idempotency_key)
     values($1,$2,$3,'queued',$4) on conflict(idempotency_key) do nothing returning id,status`,
    [organizationId,document.rows[0].id,email,idempotencyKey]);
  await pool.query(
    `insert into commercial_audit_events(organization_id,actor_user_id,action,resource_type,resource_id,after_state)
     values($1,$2,'invoice.pdf_delivery_queued','invoice',$3,$4::jsonb)`,
    [organizationId,actorId,invoiceId,JSON.stringify({recipient:email,deliveryId:inserted.rows[0]?.id||null})]);
  return inserted.rows[0]||{status:"already_queued"};
}

export async function processCommercialDocumentDeliveries(batchSize=10) {
  const pool=getPostgresPool();
  // An interrupted SMTP request has an ambiguous outcome. Do not automatically
  // resend it: an operator must explicitly accept the possibility of a duplicate.
  await pool.query(
    `update commercial_document_deliveries set status='delivery_unknown',
       last_error_code='DELIVERY_OUTCOME_UNKNOWN_MANUAL_REVIEW_REQUIRED',updated_at=now()
      where status='sending' and updated_at<=now()-interval '15 minutes'`);
  const due=await pool.query(
    `select id from commercial_document_deliveries
      where status in ('queued','failed') and next_attempt_at<=now()
      order by next_attempt_at asc limit $1`,[Math.min(Math.max(Math.trunc(batchSize),1),50)]);
  const result={scanned:due.rows.length,sent:0,failed:0,skipped:0};
  for(const item of due.rows) {
    const client=await pool.connect();
    let delivery:any;
    try {
      await client.query("begin");
      const claimed=await client.query(
        `select d.*,doc.storage_key,doc.document_type,i.invoice_number,cn.credit_note_number
           from commercial_document_deliveries d
           join commercial_invoice_documents doc on doc.id=d.document_id
           left join commercial_invoices i on i.id=doc.invoice_id
           left join commercial_credit_notes cn on cn.id=doc.credit_note_id
          where d.id=$1 and d.status in ('queued','failed') and d.next_attempt_at<=now()
          for update of d skip locked`,[item.id]);
      if(!claimed.rows[0]) { await client.query("commit"); result.skipped++; continue; }
      delivery=claimed.rows[0];
      await client.query(`update commercial_document_deliveries set status='sending',attempt_count=attempt_count+1 where id=$1`,[delivery.id]);
      await client.query("commit");
    } catch(error) { await client.query("rollback").catch(()=>undefined); result.failed++; continue; }
    finally { client.release(); }
    try {
      const verified=await User.findOne({email:String(delivery.recipient_email).toLowerCase(),emailVerified:true}).select("_id").lean();
      if(!verified) throw new Error("RECIPIENT_EMAIL_NO_LONGER_VERIFIED");
      const stream=await evidenceStorage.getPrivateObjectStream({objectKey:delivery.storage_key});
      const chunks:Buffer[]=[];
      for await(const chunk of stream) chunks.push(Buffer.from(chunk));
      const pdf=Buffer.concat(chunks);
      const filename=delivery.document_type==="invoice"?`${delivery.invoice_number}.pdf`:`${delivery.credit_note_number}.pdf`;
      const title=delivery.document_type==="invoice"?"SIMTRACE invoice":"SIMTRACE credit note";
      const sent=await sendTransactionalEmailToAddress({
        email:delivery.recipient_email,subject:`${title} ${delivery.invoice_number||delivery.credit_note_number}`,
        text:`Your ${title.toLowerCase()} is attached. Sign in to SIMTRACE to review your billing history and securely access your documents.`,
        attachment:{name:filename,contentBase64:pdf.toString("base64")},
      });
      if(sent.status!=="accepted") throw new Error(sent.reason||"EMAIL_PROVIDER_NOT_ACCEPTED");
      await pool.query(
        `update commercial_document_deliveries set status='sent',provider_message_id=$2,sent_at=now(),last_error_code=null where id=$1`,
        [delivery.id,sent.providerId||null]);
      result.sent++;
    } catch(error) {
      const attempt=Number(delivery.attempt_count||0)+1;
      await pool.query(
        `update commercial_document_deliveries set status='failed',last_error_code=$2,
           next_attempt_at=case when $3>=5 then now()+interval '365 days'
             else now()+(least(3600,power(2,$3)*60)::int*interval '1 second') end
         where id=$1`,
        [delivery.id,String(error instanceof Error?error.message:"DOCUMENT_DELIVERY_FAILED").slice(0,120),attempt]);
      result.failed++;
    }
  }
  return result;
}
