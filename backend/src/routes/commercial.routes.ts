import { Router } from "express";
import crypto from "node:crypto";
import { z } from "zod";
import { authenticate, type AuthenticatedRequest } from "../middleware/auth.middleware.js";
import { requirePersistedAccount } from "../middleware/persistedAccount.middleware.js";
import { User } from "../../db/index.js";
import { getPostgresPool } from "../db/postgres.js";
import { AppError } from "../utils/AppError.js";
import { sendSuccess } from "../utils/apiResponse.js";
import { calculateLineAmountMinor } from "../commercial/money.js";
import { classifySettlementMatch } from "../commercial/reconciliation.js";
import {
  createStripeCheckout, initiateMpesaStkPush, queryMpesaStk, retrieveStripeCheckout, refundStripePayment,
  reverseMpesaTransaction, verifyStripeWebhook, verifyMpesaCallbackToken, ProviderConfigurationError,
  ProviderRequestError,
} from "../commercial/providers.js";
import { persistAndApplyProviderEvent } from "../commercial/paymentEvents.js";
import { validateMpesaReversalFacts } from "../commercial/mpesaReversalFacts.js";
import { activatePlanAndPublishInitialVersion, createPlanVersion, publishPlanVersion } from "../commercial/planVersions.js";
import {
  generateInvoicePdf, generateCreditNotePdf, getPrivateDocumentStream,
  queueInvoicePdfEmail,
} from "../commercial/invoiceDocuments.js";
import { Readable } from "node:stream";
import { getCommercialFinanceSummary, prepareCommercialAccountingExport } from "../commercial/finance.js";
import { calculateNextBillingPeriodEnd } from "../commercial/billingPeriod.js";
import { repositories } from "../repositories/index.js";

const router = Router();
const org = Router();
const platformRoles = new Set(["super_admin", "platform_admin", "finance_admin", "billing_officer", "auditor", "compliance_officer"]);
const writePlatformRoles = new Set(["super_admin", "platform_admin", "finance_admin", "billing_officer"]);
const isUuid = (value: string) => /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(value);
const ensureCanonicalUser = async (req: AuthenticatedRequest): Promise<string> => {
  if (!req.user?.id) throw AppError.unauthorized();
  const pool=getPostgresPool();
  let persistedIdentity:any=null;
  if (!isUuid(req.user.id)) {
    persistedIdentity=await User.findById(req.user.id).select("email phone name role status isActive disabled").lean();
    if(!persistedIdentity) throw AppError.unauthorized("Persisted account is required for commercial operations");
    if(persistedIdentity.disabled===true || persistedIdentity.isActive===false || ["disabled","suspended","deleted","blocked"].includes(String(persistedIdentity.status||"").toLowerCase())) throw AppError.forbidden("Account is not active");
    req.user.email=persistedIdentity.email;
    req.user.phone=persistedIdentity.phone;
  }
  if (isUuid(req.user.id)) {
    const found=await pool.query(`select id from users where id=$1`,[req.user.id]);
    if(found.rows[0]) return String(found.rows[0].id);
  }
  const legacyId=req.user.id;
  const email=req.user.email?.trim().toLowerCase()||null;
  const phone=req.user.phone?.trim()||null;
  const matches=await pool.query(`select id,legacy_user_id from users where legacy_user_id=$1 or ($2::citext is not null and email=$2) or ($3::text is not null and phone=$3) limit 2`,[legacyId,email,phone]);
  if(matches.rows.length>1) throw new AppError("Account identity maps to more than one canonical user; manual reconciliation is required",409,"IDENTITY_LINK_AMBIGUOUS");
  if(matches.rows[0]) {
    if(matches.rows[0].legacy_user_id && matches.rows[0].legacy_user_id!==legacyId) throw AppError.forbidden("This login identity is already linked to another canonical user");
    const {rows}=await pool.query(`update users set legacy_user_id=$2,email=coalesce(email,$3),phone=coalesce(phone,$4),display_name=coalesce(display_name,$5),updated_at=now() where id=$1 returning id`,[matches.rows[0].id,legacyId,email,phone,persistedIdentity?.name||null]);
    return String(rows[0].id);
  }
  const {rows}=await pool.query(`insert into users(id,legacy_user_id,email,phone,display_name) values($1,$2,$3,$4,$5) returning id`,[isUuid(legacyId)?legacyId:crypto.randomUUID(),legacyId,email,phone,persistedIdentity?.name||null]);
  return String(rows[0].id);
};
const resolveOrganizationContext = async (req: AuthenticatedRequest, _res: any, next: any) => {
  try {
    if(!req.user) throw AppError.unauthorized();
    const canonicalUserId=await ensureCanonicalUser(req);
    const requested=String(req.headers["x-simtrace-organization-id"]||req.user.organizationId||"").trim();
    const pool=getPostgresPool();
    let organizationId=requested;
    if(organizationId) {
      if(!isUuid(organizationId)) throw AppError.badRequest("Organization context is invalid");
      const member=await pool.query(`select organization_id from organization_memberships where user_id=$1 and organization_id=$2 and status='active'`,[canonicalUserId,organizationId]);
      if(!member.rows[0]) throw AppError.forbidden("You are not an active member of this organization");
    } else {
      const memberships=await pool.query(`select organization_id from organization_memberships where user_id=$1 and status='active' order by joined_at nulls last,created_at`,[canonicalUserId]);
      if(memberships.rows.length>1) throw new AppError("Select the organization to manage using X-SimTrace-Organization-Id",409,"ORGANIZATION_SELECTION_REQUIRED");
      if(memberships.rows.length===1) organizationId=String(memberships.rows[0].organization_id);
    }
    if(!organizationId) {
      const existing=await pool.query(`select id from organizations where owner_user_id=$1 and type='personal' and status='active' order by created_at limit 1`,[canonicalUserId]);
      if(existing.rows[0]) organizationId=String(existing.rows[0].id);
      else {
        const created=await pool.query(`insert into organizations(name,slug,type,status,owner_user_id) values('Personal account',$1,'personal','active',$2) returning id`,[`personal-${canonicalUserId.slice(0,8)}-${crypto.randomBytes(3).toString("hex")}`,canonicalUserId]);
        organizationId=String(created.rows[0].id);
      }
      const ownerRole=await pool.query(`insert into roles(organization_id,name,description,is_system) values($1,'owner','Personal account owner',true) on conflict(organization_id,name) do update set description=excluded.description returning id`,[organizationId]);
      await pool.query(`insert into organization_memberships(organization_id,user_id,role_id,status,joined_at) values($1,$2,$3,'active',now()) on conflict(organization_id,user_id) do update set role_id=excluded.role_id,status='active'`,[organizationId,canonicalUserId,ownerRole.rows[0].id]);
    }
    req.user.id=canonicalUserId;
    req.user.organizationId=organizationId;
    next();
  } catch(e){next(e);}
};

const userOrgRoles = async (req: AuthenticatedRequest): Promise<string[]> => {
  if (!req.user?.id || !req.user.organizationId) return [];
  const { rows } = await getPostgresPool().query(
    `select lower(r.name) as role from organization_memberships m join roles r on r.id=m.role_id
     where m.user_id=$1 and m.organization_id=$2 and m.status='active'`,
    [req.user.id, req.user.organizationId]
  );
  return rows.map((r:any)=>String(r.role));
};
const hasPlatformRole = async (userId: string, allowed: Set<string>) => {
  if (!/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(userId)) return false;
  const { rows } = await getPostgresPool().query(`select role from platform_user_roles where user_id=$1 and active=true`,[userId]);
  return rows.some((r:any)=>allowed.has(String(r.role).toLowerCase()));
};
const requirePlatformRole = (allowed: Set<string>) => async (req: AuthenticatedRequest, _res: any, next: any) => {
  try {
    if (!req.user) throw AppError.unauthorized();
    req.user.id=await ensureCanonicalUser(req);
    if (!await hasPlatformRole(req.user.id, allowed)) throw AppError.forbidden("Persisted platform role required");
    next();
  } catch(e) { next(e); }
};
const requireCommercialAdmin = async (req: AuthenticatedRequest, _res: any, next: any) => {
  try {
    if (!req.user) throw AppError.unauthorized();
    const roles=await userOrgRoles(req);
    const platform=await hasPlatformRole(req.user.id,new Set(["super_admin","platform_admin","finance_admin","billing_officer","auditor","compliance_officer"]));
    if (!platform && !roles.some(r=>["admin","owner","institution_admin","finance_admin","finance","billing_officer","auditor","compliance_officer"].includes(r))) throw AppError.forbidden("Persisted organization or platform commercial role required");
    next();
  } catch(e) { next(e); }
};
const requireCommercialWrite = async (req: AuthenticatedRequest, _res: any, next: any) => {
  try {
    if (!req.user) throw AppError.unauthorized();
    const roles=await userOrgRoles(req);
    const platform=await hasPlatformRole(req.user.id,new Set(["super_admin","platform_admin","finance_admin","billing_officer"]));
    if (!platform && !roles.some(r=>["admin","owner","institution_admin","finance_admin","finance","billing_officer"].includes(r))) throw AppError.forbidden("Persisted commercial write role required");
    next();
  } catch(e) { next(e); }
};
const assertProductionProviderApproval = async (provider:"mpesa"|"stripe"|"bank", environment:"sandbox"|"production") => {
  if(environment!=="production") return;
  if(process.env.COMMERCIAL_LIVE_PAYMENTS_ENABLED!=="true") throw new AppError("Live payments are disabled by the platform release gate",503,"LIVE_PAYMENTS_DISABLED");
  const {rows}=await getPostgresPool().query(
    `select id from commercial_payment_providers
      where provider=$1 and environment='production' and status='active' and enabled=true
        and reviewed_by is not null and last_verified_at is not null limit 1`,[provider]);
  if(!rows[0]) throw new AppError("Provider has not completed production onboarding and independent certification",503,"PROVIDER_NOT_PRODUCTION_CERTIFIED");
};
const calculateTaxForInvoice = async (client:any, organizationId:string, subtotalMinor:bigint, currency:string) => {
  const profile=await client.query(`select tax_treatment,address from commercial_billing_profiles where organization_id=$1`,[organizationId]);
  const treatment=profile.rows[0]?.tax_treatment;
  const address=profile.rows[0]?.address||{};
  const country=String(address.country||"").toUpperCase();
  const region=String(address.region||"");
  if(!country || !treatment || treatment==="unverified") throw new AppError("Invoice issuance is blocked until billing jurisdiction and tax treatment are reviewed",409,"TAX_TREATMENT_UNVERIFIED");
  const {rows}=await client.query(`select id,tax_type,rate_basis_points,legal_reference from commercial_tax_rules where country=$1 and (region is null or region=$2) and (currency is null or currency=$3) and active=true and effective_from<=current_date and (effective_to is null or effective_to>=current_date) order by (region is not null) desc,(currency is not null) desc,effective_from desc limit 1`,[country,region,currency]);
  const rule=rows[0];
  if(!rule) throw new AppError("No currently effective, finance-approved tax rule exists for this billing jurisdiction and currency",409,"TAX_RULE_UNAVAILABLE");
  const nonTaxableTypes=["exempt","zero_rated","non_taxable"];
  if(nonTaxableTypes.includes(treatment) && (rule.tax_type!==treatment || Number(rule.rate_basis_points)!==0)) throw new AppError("Billing profile tax treatment does not match the approved tax rule",409,"TAX_RULE_MISMATCH");
  if(treatment==="taxable" && !["vat","gst","sales_tax"].includes(rule.tax_type)) throw new AppError("Taxable billing profile requires an approved applicable tax rule",409,"TAX_RULE_MISMATCH");
  if(![...nonTaxableTypes,"taxable"].includes(treatment)) throw new AppError("Unsupported tax treatment",409,"TAX_TREATMENT_UNSUPPORTED");
  const rate=BigInt(rule.rate_basis_points);
  const taxMinor=(subtotalMinor*rate+5000n)/10000n;
  return {taxMinor,ruleId:rule.id,treatment,country,taxType:rule.tax_type,rateBasisPoints:Number(rule.rate_basis_points),legalReference:rule.legal_reference||null};
};

const audit = async (x: { orgId?: string; actor: string; action: string; resource: string; resourceId?: string; before?: unknown; after?: unknown; ip?: string }) => {
  await getPostgresPool().query(
    `insert into commercial_audit_events(organization_id,actor_user_id,action,resource_type,resource_id,before_state,after_state,ip_address)
     values($1,$2,$3,$4,$5,$6::jsonb,$7::jsonb,$8::inet)`,
    [x.orgId ?? null, x.actor, x.action, x.resource, x.resourceId ?? null, x.before == null ? null : JSON.stringify(x.before), x.after == null ? null : JSON.stringify(x.after), x.ip ?? null]
  );
};

// Platform-wide metrics are restricted to the Super Admin role and are computed
// from canonical records. Missing schema or unavailable sources return an error,
// never fabricated zeroes.
router.get("/access", authenticate, requirePersistedAccount, async (req:AuthenticatedRequest,res,next)=>{
  try {
    req.user!.id=await ensureCanonicalUser(req);
    const pool=getPostgresPool();
    let memberships=await pool.query(`select o.id as organization_id,o.name as organization_name,lower(r.name) as role from organization_memberships m join organizations o on o.id=m.organization_id left join roles r on r.id=m.role_id where m.user_id=$1 and m.status='active' order by o.created_at`,[req.user!.id]);
    if(memberships.rows.length===0) {
      const existing=await pool.query(`select id from organizations where owner_user_id=$1 and type='personal' and status='active' order by created_at limit 1`,[req.user!.id]);
      let orgId=existing.rows[0]?.id;
      if(!orgId) { const created=await pool.query(`insert into organizations(name,slug,type,status,owner_user_id) values('Personal account',$1,'personal','active',$2) returning id`,[`personal-${req.user!.id.slice(0,8)}-${crypto.randomBytes(3).toString("hex")}`,req.user!.id]); orgId=created.rows[0].id; }
      const ownerRole=await pool.query(`insert into roles(organization_id,name,description,is_system) values($1,'owner','Personal account owner',true) on conflict(organization_id,name) do update set description=excluded.description returning id`,[orgId]);
      await pool.query(`insert into organization_memberships(organization_id,user_id,role_id,status,joined_at) values($1,$2,$3,'active',now()) on conflict(organization_id,user_id) do update set role_id=excluded.role_id,status='active'`,[orgId,req.user!.id,ownerRole.rows[0].id]);
      memberships=await pool.query(`select o.id as organization_id,o.name as organization_name,lower(r.name) as role from organization_memberships m join organizations o on o.id=m.organization_id left join roles r on r.id=m.role_id where m.user_id=$1 and m.status='active' order by o.created_at`,[req.user!.id]);
    }
    const platform=await pool.query(`select role from platform_user_roles where user_id=$1 and active=true`,[req.user!.id]);
    const platformRoleNames=platform.rows.map((r:any)=>String(r.role).toLowerCase());
    const organizationRoles=memberships.rows.map((r:any)=>String(r.role||"").toLowerCase());
    const canAccessCommercialAdmin=platformRoleNames.some((r:string)=>platformRoles.has(r))||organizationRoles.some((r:string)=>["admin","owner","institution_admin","finance_admin","finance","billing_officer","auditor","compliance_officer"].includes(r));
    sendSuccess(res,{canAccessCommercialAdmin,isSuperAdmin:platformRoleNames.includes("super_admin"),platformRoles:platformRoleNames,organizations:memberships.rows},"Commercial access resolved");
  } catch(e){next(e);}
});

router.get("/admin/overview", authenticate, requirePersistedAccount, async (req: AuthenticatedRequest, res, next) => {
  try {
    req.user!.id=await ensureCanonicalUser(req);
    if (!await hasPlatformRole(req.user!.id,new Set(["super_admin"]))) throw AppError.forbidden("Persisted Super Admin role required");
    const pool = getPostgresPool();
    const [users, organizations, subscriptions, invoices, payments, exceptions, providers] = await Promise.all([
      pool.query(`select count(*)::int as total, count(*) filter(where status='active')::int as active from users`),
      pool.query(`select count(*)::int as total, count(*) filter(where status='active')::int as active from organizations`),
      pool.query(`select count(*)::int as total, count(*) filter(where status='active')::int as active, count(*) filter(where status='trialing')::int as trialing, count(*) filter(where status='past_due')::int as past_due from subscriptions`),
      pool.query(`select count(*)::int as total, count(*) filter(where status in ('issued','overdue','partially_paid'))::int as outstanding, coalesce(sum(amount_paid_minor),0)::text as paid_minor, coalesce(sum(total_minor-amount_paid_minor-credited_minor) filter(where status in ('issued','overdue','partially_paid')),0)::text as outstanding_minor from commercial_invoices`),
      pool.query(`select count(*)::int as total, count(*) filter(where status='succeeded')::int as succeeded, count(*) filter(where status='failed')::int as failed from commercial_payment_attempts`),
      pool.query(`select count(*)::int as open from commercial_reconciliation_exceptions where status in ('open','investigating')`),
      pool.query(`select provider,status,environment,enabled,last_verified_at from commercial_payment_providers order by provider,environment`),
    ]);
    const livePaymentProviders:Record<string,string>={mpesa:"not_configured",stripe:"not_configured",bank:"not_configured"};
    for(const p of providers.rows) livePaymentProviders[p.provider]=p.enabled&&p.status==="active"?"active":p.status;
    sendSuccess(res, { source: "canonical_postgresql_ledgers", generatedAt: new Date().toISOString(), users: users.rows[0], organizations: organizations.rows[0], subscriptions: subscriptions.rows[0], invoices: invoices.rows[0], payments: payments.rows[0], reconciliation: exceptions.rows[0], recurringRevenue: { status: "not_calculated_without_recurring_price_schedule", currency: null, minorUnits: null }, livePaymentProviders });
  } catch (e) { next(e); }
});


router.get("/admin/finance/summary", authenticate, requirePersistedAccount, requirePlatformRole(platformRoles), async (req:AuthenticatedRequest,res,next)=>{
  try {
    const query=z.object({
      from:z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
      to:z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
      currency:z.string().length(3).optional(),
    }).parse(req.query);
    const fromDate=new Date(`${query.from}T00:00:00Z`);
    const toDate=new Date(`${query.to}T00:00:00Z`);
    if(Number.isNaN(fromDate.getTime())||Number.isNaN(toDate.getTime())||toDate<fromDate||
       (toDate.getTime()-fromDate.getTime())>366*86400000) throw AppError.badRequest("Finance report period must be valid and no longer than 367 calendar days");
    const report=await getCommercialFinanceSummary({from:query.from,to:query.to,currency:query.currency});
    sendSuccess(res,report,"Financial summary from canonical commercial ledgers");
  } catch(e){next(e);}
});

router.get("/admin/accounting/mappings", authenticate, requirePersistedAccount, requirePlatformRole(platformRoles), async (req:AuthenticatedRequest,res,next)=>{
  try {
    const provider=String(req.query.provider||"csv_generic");
    const {rows}=await getPostgresPool().query(
      `select id,provider,source_account,target_account,currency,active,created_by,approved_by,created_at
         from commercial_accounting_mappings where provider=$1 order by source_account,currency`,[provider]);
    sendSuccess(res,rows,"Accounting account mappings");
  } catch(e){next(e);}
});

router.post("/admin/accounting/mappings", authenticate, requirePersistedAccount, requirePlatformRole(writePlatformRoles), async (req:AuthenticatedRequest,res,next)=>{
  try {
    const body=z.object({
      provider:z.string().regex(/^[a-z0-9_-]{2,40}$/),
      sourceAccount:z.enum(["payment_clearing","accounts_receivable","customer_refunds","sales_returns","deferred_revenue","subscription_revenue"]),
      targetAccount:z.string().min(1).max(80),
      currency:z.string().length(3).transform(v=>v.toUpperCase()).optional(),
    }).parse(req.body);
    const {rows}=await getPostgresPool().query(
      `insert into commercial_accounting_mappings(provider,source_account,target_account,currency,active,created_by)
       values($1,$2,$3,$4,false,$5) returning *`,
      [body.provider,body.sourceAccount,body.targetAccount,body.currency||null,req.user!.id]);
    await audit({actor:req.user!.id,action:"accounting_mapping.created",resource:"accounting_mapping",resourceId:rows[0].id,ip:req.ip,after:rows[0]});
    res.status(201); sendSuccess(res,rows[0],"Accounting mapping created inactive; independent approval is required",201);
  } catch(e){next(e);}
});

router.post("/admin/accounting/mappings/:id/approve", authenticate, requirePersistedAccount, requirePlatformRole(writePlatformRoles), async (req:AuthenticatedRequest,res,next)=>{
  try {
    const {rows}=await getPostgresPool().query(
      `update commercial_accounting_mappings set approved_by=$2
        where id=$1 and active=false and approved_by is null and created_by<>$2 returning *`,
      [req.params.id,req.user!.id]);
    if(!rows[0]) throw new AppError("Mapping cannot be self-approved or is not awaiting approval",409,"ACCOUNTING_MAPPING_APPROVAL_CONFLICT");
    await audit({actor:req.user!.id,action:"accounting_mapping.approved",resource:"accounting_mapping",resourceId:req.params.id,ip:req.ip,after:{approvedBy:req.user!.id}});
    sendSuccess(res,rows[0],"Accounting mapping independently approved");
  } catch(e){next(e);}
});

router.post("/admin/accounting/mappings/:id/activate", authenticate, requirePersistedAccount, requirePlatformRole(writePlatformRoles), async (req:AuthenticatedRequest,res,next)=>{
  try {
    const {rows}=await getPostgresPool().query(
      `update commercial_accounting_mappings set active=true
        where id=$1 and active=false and approved_by is not null returning *`,
      [req.params.id]);
    if(!rows[0]) throw new AppError("Accounting mapping requires independent approval before activation",409,"ACCOUNTING_MAPPING_ACTIVATION_CONFLICT");
    await audit({actor:req.user!.id,action:"accounting_mapping.activated",resource:"accounting_mapping",resourceId:req.params.id,ip:req.ip,after:{active:true}});
    sendSuccess(res,rows[0],"Accounting mapping activated");
  } catch(e){next(e);}
});

router.get("/admin/accounting/exports", authenticate, requirePersistedAccount, requirePlatformRole(platformRoles), async (_req:AuthenticatedRequest,res,next)=>{
  try {
    const {rows}=await getPostgresPool().query(
      `select id,provider,period_start,period_end,status,currency,export_hash,row_count,
              created_by,approved_by,external_reference,created_at,exported_at
         from commercial_accounting_exports order by created_at desc limit 100`);
    sendSuccess(res,rows,"Accounting export history");
  } catch(e){next(e);}
});

router.post("/admin/accounting/exports", authenticate, requirePersistedAccount, requirePlatformRole(writePlatformRoles), async (req:AuthenticatedRequest,res,next)=>{
  try {
    const body=z.object({
      provider:z.string().regex(/^[a-z0-9_-]{2,40}$/).default("csv_generic"),
      from:z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
      to:z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
      currency:z.string().length(3).transform(v=>v.toUpperCase()).optional(),
    }).parse(req.body);
    if(new Date(body.to)<new Date(body.from)) throw AppError.badRequest("Accounting export period is invalid");
    const result=await prepareCommercialAccountingExport({from:body.from,to:body.to,currency:body.currency,provider:body.provider,createdBy:req.user!.id});
    await audit({actor:req.user!.id,action:"accounting_export.prepared",resource:"accounting_export",resourceId:result.export.id,ip:req.ip,after:{exportHash:result.export.export_hash,rowCount:result.export.row_count}});
    res.status(result.alreadyPrepared?200:201); sendSuccess(res,result,"Balanced accounting export prepared; independent approval is required",result.alreadyPrepared?200:201);
  } catch(e){next(e);}
});

router.post("/admin/accounting/exports/:id/approve", authenticate, requirePersistedAccount, requirePlatformRole(writePlatformRoles), async (req:AuthenticatedRequest,res,next)=>{
  try {
    const client=await getPostgresPool().connect();
    try {
      await client.query("begin");
      const found=await client.query(`select id,created_by,status from commercial_accounting_exports where id=$1 for update`,[req.params.id]);
      const item=found.rows[0];
      if(!item) throw AppError.notFound("Accounting export not found");
      if(item.created_by===req.user!.id) throw AppError.forbidden("Export creator cannot approve their own accounting export");
      if(item.status!=="prepared") throw new AppError("Accounting export is not awaiting approval",409,"ACCOUNTING_EXPORT_STATE_CONFLICT");
      const {rows}=await client.query(
        `update commercial_accounting_exports set status='approved',approved_by=$2 where id=$1 returning *`,
        [req.params.id,req.user!.id]);
      await client.query("commit");
      await audit({actor:req.user!.id,action:"accounting_export.approved",resource:"accounting_export",resourceId:req.params.id,ip:req.ip,after:{approvedBy:req.user!.id}});
      sendSuccess(res,rows[0],"Accounting export independently approved");
    } catch(e){await client.query("rollback").catch(()=>undefined);throw e;}
    finally{client.release();}
  } catch(e){next(e);}
});

router.get("/admin/accounting/exports/:id/csv", authenticate, requirePersistedAccount, requirePlatformRole(platformRoles), async (req:AuthenticatedRequest,res,next)=>{
  try {
    const pool=getPostgresPool();
    const header=await pool.query(`select id,status,provider,period_start,period_end,currency from commercial_accounting_exports where id=$1`,[req.params.id]);
    if(!header.rows[0]) throw AppError.notFound("Accounting export not found");
    if(!["approved","exported"].includes(header.rows[0].status)) throw AppError.forbidden("Accounting export must be independently approved before download");
    const {rows}=await pool.query(
      `select source_type,source_id,account_code,debit_minor,credit_minor,currency,memo
         from commercial_accounting_export_rows where export_id=$1 order by source_type,source_id,account_code`,
      [req.params.id]);
    const csvCell=(value:unknown)=>`"${String(value??"").replace(/"/g,'""')}"`;
    const csv=[
      ["source_type","source_id","account_code","debit_minor","credit_minor","currency","memo"].join(","),
      ...rows.map((r:any)=>[r.source_type,r.source_id,r.account_code,r.debit_minor,r.credit_minor,r.currency,r.memo].map(csvCell).join(",")),
    ].join("\r\n");
    res.setHeader("Content-Type","text/csv; charset=utf-8");
    res.setHeader("Content-Disposition",`attachment; filename="simtrace-accounting-${req.params.id}.csv"`);
    res.setHeader("Cache-Control","private, no-store");
    res.send(csv);
  } catch(e){next(e);}
});

router.post("/admin/accounting/exports/:id/mark-exported", authenticate, requirePersistedAccount, requirePlatformRole(writePlatformRoles), async (req:AuthenticatedRequest,res,next)=>{
  try {
    const body=z.object({externalReference:z.string().min(3).max(160)}).parse(req.body);
    const {rows}=await getPostgresPool().query(
      `update commercial_accounting_exports set status='exported',external_reference=$2,exported_at=now()
        where id=$1 and status='approved' and approved_by is not null returning *`,
      [req.params.id,body.externalReference]);
    if(!rows[0]) throw new AppError("Only an approved export can be marked as delivered to the accounting system",409,"ACCOUNTING_EXPORT_STATE_CONFLICT");
    await audit({actor:req.user!.id,action:"accounting_export.marked_exported",resource:"accounting_export",resourceId:req.params.id,ip:req.ip,after:{externalReference:body.externalReference}});
    sendSuccess(res,rows[0],"Accounting export delivery recorded. This records a manual/external import reference; it is not a live accounting API integration.");
  } catch(e){next(e);}
});

router.get("/admin/plans", authenticate, requirePersistedAccount, requirePlatformRole(platformRoles), async (_req: AuthenticatedRequest, res, next) => {
  try { const { rows } = await getPostgresPool().query(`select * from subscription_plans order by created_at desc`); sendSuccess(res, rows); } catch (e) { next(e); }
});
router.post("/admin/plans", authenticate, requirePersistedAccount, requirePlatformRole(writePlatformRoles), async (req: AuthenticatedRequest, res, next) => {
  try {
    const body = z.object({ code: z.string().regex(/^[a-z0-9][a-z0-9_-]{1,39}$/), name: z.string().min(2).max(100), description: z.string().max(500).optional(), priceMinor: z.number().int().nonnegative().max(Number.MAX_SAFE_INTEGER), currency: z.string().length(3).transform(v => v.toUpperCase()), billingInterval: z.enum(["monthly","yearly","one_time"]), intervalCount: z.number().int().positive().max(24).default(1), trialDays: z.number().int().min(0).max(365).default(0), targetCustomerTypes: z.array(z.enum(["personal","family","enterprise","telecom","law_enforcement","insurance","reseller"])).min(1), limits: z.record(z.string(), z.unknown()).default({}), features: z.record(z.string(), z.unknown()).default({}) }).parse(req.body);
    const { rows } = await getPostgresPool().query(`insert into subscription_plans(code,name,description,price_minor,currency,billing_interval,interval_count,trial_days,target_customer_types,limits,features,active,created_by) values($1,$2,$3,$4,$5,$6,$7,$8,$9,$10::jsonb,$11::jsonb,false,$12) returning *`, [body.code,body.name,body.description??null,body.priceMinor,body.currency,body.billingInterval,body.intervalCount,body.trialDays,body.targetCustomerTypes,JSON.stringify(body.limits),JSON.stringify(body.features),req.user!.id]);
    await getPostgresPool().query(`insert into commercial_plan_entitlements(plan_id,feature_key,enabled,quantity) select $1,key,case when value='false'::jsonb or value='null'::jsonb then false else true end,case when jsonb_typeof(value)='number' then (value#>>'{}')::bigint else null end from jsonb_each($2::jsonb) on conflict(plan_id,feature_key) do update set enabled=excluded.enabled,quantity=excluded.quantity`,[rows[0].id,JSON.stringify(body.features)]);
    await audit({ actor:req.user!.id, action:"plan.created_inactive", resource:"subscription_plan", resourceId:rows[0].id, ip:req.ip, after:rows[0] });
    res.status(201); sendSuccess(res, rows[0], "Plan created inactive; activation requires separate governance review", 201);
  } catch (e) { next(e); }
});
router.post("/admin/plans/:id/activate", authenticate, requirePersistedAccount, requirePlatformRole(writePlatformRoles), async (req: AuthenticatedRequest, res, next) => {
  try {
    const plan=await getPostgresPool().query(`select id,code,name,active,created_by from subscription_plans where id=$1`,[req.params.id]);
    if(!plan.rows[0]) throw AppError.notFound("Plan not found");
    if(String(plan.rows[0].created_by||"")===req.user!.id) throw AppError.forbidden("A different administrator must approve plan activation");
    const activated=await activatePlanAndPublishInitialVersion(req.params.id,req.user!.id);
    await audit({actor:req.user!.id,action:"plan.activated",resource:"subscription_plan",resourceId:req.params.id,ip:req.ip,before:plan.rows[0],after:activated});
    sendSuccess(res,activated,"Plan activated by independent administrator with an immutable initial version");
  } catch(e){next(e);}
});

router.get("/admin/plans/:id/versions", authenticate, requirePersistedAccount, requirePlatformRole(platformRoles), async (req:AuthenticatedRequest,res,next)=>{
  try {
    const {rows}=await getPostgresPool().query(
      `select id,plan_id,version_number,snapshot,change_reason,status,created_by,approved_by,
              approved_at,scheduled_for,published_at,published_by,superseded_at,archived_at,snapshot_sha256,created_at
         from commercial_plan_versions where plan_id=$1 order by version_number desc`,[req.params.id]);
    sendSuccess(res,rows,"Immutable plan version history");
  } catch(e){next(e);}
});

router.post("/admin/plans/:id/versions", authenticate, requirePersistedAccount, requirePlatformRole(writePlatformRoles), async (req:AuthenticatedRequest,res,next)=>{
  try {
    const body=z.object({
      changeReason:z.string().min(10).max(500),
      changes:z.object({
        name:z.string().min(2).max(100).optional(),
        description:z.string().max(500).nullable().optional(),
        priceMinor:z.number().int().nonnegative().max(Number.MAX_SAFE_INTEGER).transform(String).optional(),
        currency:z.string().length(3).transform(v=>v.toUpperCase()).optional(),
        billingInterval:z.enum(["monthly","yearly","one_time"]).optional(),
        intervalCount:z.number().int().positive().max(24).optional(),
        trialDays:z.number().int().min(0).max(365).optional(),
        targetCustomerTypes:z.array(z.enum(["personal","family","enterprise","telecom","law_enforcement","insurance","reseller"])).min(1).optional(),
        limits:z.record(z.string(),z.unknown()).optional(),
        features:z.record(z.string(),z.unknown()).optional(),
        entitlements:z.array(z.object({featureKey:z.string().min(1).max(100),enabled:z.boolean(),quantity:z.string().regex(/^\d+$/).nullable().optional()})).optional(),
      }).default({}),
    }).parse(req.body);
    const version=await createPlanVersion({planId:req.params.id,createdBy:req.user!.id,changeReason:body.changeReason,changes:body.changes as any});
    await audit({actor:req.user!.id,action:"plan_version.draft_created",resource:"plan_version",resourceId:version.id,ip:req.ip,after:{planId:req.params.id,versionNumber:version.version_number,snapshotSha256:version.snapshot_sha256}});
    res.status(201); sendSuccess(res,version,"Immutable plan version draft created",201);
  } catch(e){next(e);}
});

router.post("/admin/plan-versions/:id/submit", authenticate, requirePersistedAccount, requirePlatformRole(writePlatformRoles), async (req:AuthenticatedRequest,res,next)=>{
  try {
    const {rows}=await getPostgresPool().query(
      `update commercial_plan_versions set status='pending_approval'
        where id=$1 and status='draft' and created_by=$2 returning id,plan_id,version_number,status`,
      [req.params.id,req.user!.id]);
    if(!rows[0]) throw new AppError("Only the creator can submit an existing draft for independent approval",409,"PLAN_VERSION_STATE_CONFLICT");
    await audit({actor:req.user!.id,action:"plan_version.submitted",resource:"plan_version",resourceId:req.params.id,ip:req.ip,after:rows[0]});
    sendSuccess(res,rows[0],"Plan version submitted for independent approval");
  } catch(e){next(e);}
});

router.post("/admin/plan-versions/:id/approve", authenticate, requirePersistedAccount, requirePlatformRole(writePlatformRoles), async (req:AuthenticatedRequest,res,next)=>{
  try {
    const client=await getPostgresPool().connect();
    try {
      await client.query("begin");
      const found=await client.query(`select id,created_by,status from commercial_plan_versions where id=$1 for update`,[req.params.id]);
      const version=found.rows[0];
      if(!version) throw AppError.notFound("Plan version not found");
      if(version.created_by===req.user!.id) throw AppError.forbidden("Plan version creator cannot approve their own version");
      if(version.status!=="pending_approval") throw new AppError("Plan version is not awaiting approval",409,"PLAN_VERSION_STATE_CONFLICT");
      const {rows}=await client.query(
        `update commercial_plan_versions set status='approved',approved_by=$2,approved_at=now()
          where id=$1 returning id,plan_id,version_number,status,approved_by,approved_at`,
        [req.params.id,req.user!.id]);
      await client.query("commit");
      await audit({actor:req.user!.id,action:"plan_version.approved",resource:"plan_version",resourceId:req.params.id,ip:req.ip,after:rows[0]});
      sendSuccess(res,rows[0],"Plan version independently approved");
    } catch(e){await client.query("rollback").catch(()=>undefined);throw e;}
    finally{client.release();}
  } catch(e){next(e);}
});

router.post("/admin/plan-versions/:id/publish", authenticate, requirePersistedAccount, requirePlatformRole(writePlatformRoles), async (req:AuthenticatedRequest,res,next)=>{
  try {
    const body=z.object({scheduledFor:z.string().datetime().optional()}).parse(req.body||{});
    if(body.scheduledFor&&new Date(body.scheduledFor).getTime()>Date.now()) {
      const {rows}=await getPostgresPool().query(
        `update commercial_plan_versions set status='scheduled',scheduled_for=$2
          where id=$1 and status='approved' returning id,plan_id,version_number,status,scheduled_for`,
        [req.params.id,body.scheduledFor]);
      if(!rows[0]) throw new AppError("Only an approved plan version can be scheduled",409,"PLAN_VERSION_STATE_CONFLICT");
      await audit({actor:req.user!.id,action:"plan_version.scheduled",resource:"plan_version",resourceId:req.params.id,ip:req.ip,after:rows[0]});
      sendSuccess(res,rows[0],"Plan version scheduled for publication");
      return;
    }
    const published=await publishPlanVersion(req.params.id,req.user!.id);
    await audit({actor:req.user!.id,action:"plan_version.publish_requested",resource:"plan_version",resourceId:req.params.id,ip:req.ip,after:published});
    sendSuccess(res,published,"Plan version published");
  } catch(e){next(e);}
});

router.post("/admin/plan-versions/:id/reject", authenticate, requirePersistedAccount, requirePlatformRole(writePlatformRoles), async (req:AuthenticatedRequest,res,next)=>{
  try {
    const body=z.object({reason:z.string().min(5).max(500)}).parse(req.body);
    const {rows}=await getPostgresPool().query(
      `update commercial_plan_versions set status='rejected'
        where id=$1 and status='pending_approval' and created_by<>$2
        returning id,plan_id,version_number,status`,
      [req.params.id,req.user!.id]);
    if(!rows[0]) throw new AppError("Plan version cannot be rejected by this user or in its current state",409,"PLAN_VERSION_STATE_CONFLICT");
    await audit({actor:req.user!.id,action:"plan_version.rejected",resource:"plan_version",resourceId:req.params.id,ip:req.ip,after:{...rows[0],reason:body.reason}});
    sendSuccess(res,rows[0],"Plan version rejected");
  } catch(e){next(e);}
});

router.get("/admin/promotions", authenticate, requirePersistedAccount, requirePlatformRole(platformRoles), async (_req:AuthenticatedRequest,res,next)=>{
  try {
    const {rows}=await getPostgresPool().query(
      `select id,code,description,discount_type,discount_value,currency,max_discount_minor,
              max_redemptions,redemption_count,max_per_organization,minimum_invoice_minor,
              first_purchase_only,eligible_plan_codes,eligible_customer_types,stackable,
              trial_extension_days,starts_at,ends_at,active,created_by,approved_by,created_at,updated_at
         from commercial_promotions order by created_at desc`);
    sendSuccess(res,rows,"Commercial promotions");
  } catch(e){next(e);}
});

router.post("/admin/promotions", authenticate, requirePersistedAccount, requirePlatformRole(writePlatformRoles), async (req:AuthenticatedRequest,res,next)=>{
  try {
    const body=z.object({
      code:z.string().regex(/^[A-Za-z0-9][A-Za-z0-9_-]{2,39}$/).transform(v=>v.toUpperCase()),
      description:z.string().max(500).optional(),
      discountType:z.enum(["percent","fixed"]),
      discountValue:z.number().int().positive().max(100000000000),
      currency:z.string().length(3).transform(v=>v.toUpperCase()).optional(),
      maxDiscountMinor:z.number().int().positive().max(Number.MAX_SAFE_INTEGER).optional(),
      maxRedemptions:z.number().int().positive().max(10000000).optional(),
      maxPerOrganization:z.number().int().positive().max(100).default(1),
      minimumInvoiceMinor:z.number().int().nonnegative().max(Number.MAX_SAFE_INTEGER).default(0),
      firstPurchaseOnly:z.boolean().default(false),
      eligiblePlanCodes:z.array(z.string().min(1).max(40)).default([]),
      eligibleCustomerTypes:z.array(z.enum(["personal","family","enterprise","telecom","law_enforcement","insurance","reseller"])).default([]),
      stackable:z.boolean().default(false),
      trialExtensionDays:z.number().int().min(0).max(365).default(0),
      startsAt:z.string().datetime(),
      endsAt:z.string().datetime(),
    }).parse(req.body);
    if(body.discountType==="percent"&&body.discountValue>100) throw AppError.badRequest("Percentage discounts use whole percentage points from 1 to 100");
    if(new Date(body.endsAt)<=new Date(body.startsAt)) throw AppError.badRequest("Promotion end date must be after its start date");
    const {rows}=await getPostgresPool().query(
      `insert into commercial_promotions
        (code,description,discount_type,discount_value,currency,max_discount_minor,max_redemptions,
         max_per_organization,minimum_invoice_minor,first_purchase_only,eligible_plan_codes,
         eligible_customer_types,stackable,trial_extension_days,starts_at,ends_at,created_by,active)
       values($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15,$16,$17,false)
       returning *`,
      [body.code,body.description||null,body.discountType,body.discountValue,body.currency||null,
       body.maxDiscountMinor||null,body.maxRedemptions||null,body.maxPerOrganization,
       body.minimumInvoiceMinor,body.firstPurchaseOnly,body.eligiblePlanCodes.map(code=>code.toLowerCase()),body.eligibleCustomerTypes,
       body.stackable,body.trialExtensionDays,body.startsAt,body.endsAt,req.user!.id]);
    await audit({actor:req.user!.id,action:"promotion.created",resource:"promotion",resourceId:rows[0].id,ip:req.ip,after:{code:body.code,discountType:body.discountType,discountValue:body.discountValue}});
    res.status(201); sendSuccess(res,rows[0],"Promotion created inactive; independent approval is required",201);
  } catch(e){next(e);}
});

router.post("/admin/promotions/:id/approve", authenticate, requirePersistedAccount, requirePlatformRole(writePlatformRoles), async (req:AuthenticatedRequest,res,next)=>{
  try {
    const {rows}=await getPostgresPool().query(
      `update commercial_promotions set approved_by=$2,updated_at=now()
        where id=$1 and active=false and approved_by is null and created_by<>$2 returning *`,
      [req.params.id,req.user!.id]);
    if(!rows[0]) throw new AppError("Promotion is missing, already approved, active, or cannot be self-approved",409,"PROMOTION_APPROVAL_CONFLICT");
    await audit({actor:req.user!.id,action:"promotion.approved",resource:"promotion",resourceId:req.params.id,ip:req.ip,after:{approvedBy:req.user!.id}});
    sendSuccess(res,rows[0],"Promotion independently approved; activation remains a separate action");
  } catch(e){next(e);}
});

router.post("/admin/promotions/:id/activate", authenticate, requirePersistedAccount, requirePlatformRole(writePlatformRoles), async (req:AuthenticatedRequest,res,next)=>{
  try {
    const {rows}=await getPostgresPool().query(
      `update commercial_promotions set active=true,updated_at=now()
        where id=$1 and active=false and approved_by is not null
        returning id,code,active,starts_at,ends_at,approved_by`,
      [req.params.id]);
    if(!rows[0]) throw new AppError("Promotion must be independently approved before activation",409,"PROMOTION_ACTIVATION_CONFLICT");
    await audit({actor:req.user!.id,action:"promotion.activated",resource:"promotion",resourceId:req.params.id,ip:req.ip,after:rows[0]});
    sendSuccess(res,rows[0],"Promotion activated; eligibility and dates are still enforced at redemption");
  } catch(e){next(e);}
});

router.post("/admin/promotions/:id/deactivate", authenticate, requirePersistedAccount, requirePlatformRole(writePlatformRoles), async (req:AuthenticatedRequest,res,next)=>{
  try {
    const {rows}=await getPostgresPool().query(
      `update commercial_promotions set active=false,updated_at=now() where id=$1 returning id,code,active`,
      [req.params.id]);
    if(!rows[0]) throw AppError.notFound("Promotion not found");
    await audit({actor:req.user!.id,action:"promotion.deactivated",resource:"promotion",resourceId:req.params.id,ip:req.ip,after:rows[0]});
    sendSuccess(res,rows[0],"Promotion deactivated; prior invoice pricing remains unchanged");
  } catch(e){next(e);}
});

router.get("/admin/document-deliveries", authenticate, requirePersistedAccount, requirePlatformRole(platformRoles), async (req:AuthenticatedRequest,res,next)=>{
  try {
    const status=String(req.query.status||"");
    const params:any[]=[];let where="";
    if(status&&["queued","sending","sent","failed","delivery_unknown","cancelled"].includes(status)){params.push(status);where="where d.status=$1";}
    const {rows}=await getPostgresPool().query(
      `select d.id,d.organization_id,d.document_id,d.recipient_email,d.status,d.attempt_count,
              d.last_error_code,d.next_attempt_at,d.sent_at,d.created_at,d.updated_at,
              doc.document_type,i.invoice_number,cn.credit_note_number
         from commercial_document_deliveries d
         join commercial_invoice_documents doc on doc.id=d.document_id and doc.organization_id=d.organization_id
         left join commercial_invoices i on i.id=doc.invoice_id
         left join commercial_credit_notes cn on cn.id=doc.credit_note_id
         ${where} order by d.created_at desc limit 250`,params);
    sendSuccess(res,rows,"Private financial document delivery history");
  } catch(e){next(e);}
});

router.post("/admin/document-deliveries/:id/retry", authenticate, requirePersistedAccount, requirePlatformRole(writePlatformRoles), async (req:AuthenticatedRequest,res,next)=>{
  try {
    const body=z.object({confirmPossibleDuplicate:z.boolean().default(false),reason:z.string().min(10).max(500)}).parse(req.body);
    const existing=await getPostgresPool().query(`select status from commercial_document_deliveries where id=$1`,[req.params.id]);
    if(!existing.rows[0]) throw AppError.notFound("Document delivery not found");
    if(existing.rows[0].status==="delivery_unknown"&&!body.confirmPossibleDuplicate) throw AppError.badRequest("This delivery has an unknown provider outcome. Explicitly confirm that a duplicate email may be sent before retrying.");
    if(!["failed","delivery_unknown"].includes(existing.rows[0].status)) throw new AppError("Only failed or outcome-unknown deliveries can be retried",409,"DOCUMENT_DELIVERY_RETRY_CONFLICT");
    const {rows}=await getPostgresPool().query(
      `update commercial_document_deliveries set status='queued',next_attempt_at=now(),last_error_code=null,updated_at=now()
        where id=$1 and status=$2 returning id,status,attempt_count,next_attempt_at`,
      [req.params.id,existing.rows[0].status]);
    if(!rows[0]) throw new AppError("Document delivery state changed before retry",409,"DOCUMENT_DELIVERY_RETRY_CONFLICT");
    await audit({actor:req.user!.id,action:"financial_document.delivery_retry_authorized",resource:"document_delivery",resourceId:req.params.id,ip:req.ip,after:{reason:body.reason,possibleDuplicate:existing.rows[0].status==="delivery_unknown"}});
    sendSuccess(res,rows[0],"Document delivery retry queued");
  } catch(e){next(e);}
});

router.get("/admin/dunning-policies", authenticate, requirePersistedAccount, requirePlatformRole(platformRoles), async (_req:AuthenticatedRequest,res,next)=>{
  try {
    const {rows}=await getPostgresPool().query(
      `select id,name,currency,retry_offsets_days,grace_period_days,suspend_after_days,
              active,created_by,approved_by,created_at
         from commercial_dunning_policies order by created_at desc`);
    sendSuccess(res,rows,"Dunning policies");
  } catch(e){next(e);}
});

router.post("/admin/dunning-policies", authenticate, requirePersistedAccount, requirePlatformRole(writePlatformRoles), async (req:AuthenticatedRequest,res,next)=>{
  try {
    const body=z.object({
      name:z.string().min(3).max(100),
      currency:z.string().length(3).transform(v=>v.toUpperCase()).optional(),
      retryOffsetsDays:z.array(z.number().int().min(0).max(180)).min(1).max(10),
      gracePeriodDays:z.number().int().min(0).max(90).default(7),
      suspendAfterDays:z.number().int().min(1).max(180).default(14),
    }).parse(req.body);
    if(body.retryOffsetsDays.some((v,i)=>i>0&&v<body.retryOffsetsDays[i-1])) throw AppError.badRequest("Retry offsets must be in ascending order");
    const {rows}=await getPostgresPool().query(
      `insert into commercial_dunning_policies(name,currency,retry_offsets_days,grace_period_days,suspend_after_days,active,created_by)
       values($1,$2,$3,$4,$5,false,$6) returning *`,
      [body.name,body.currency||null,body.retryOffsetsDays,body.gracePeriodDays,body.suspendAfterDays,req.user!.id]);
    await audit({actor:req.user!.id,action:"dunning_policy.created",resource:"dunning_policy",resourceId:rows[0].id,ip:req.ip,after:rows[0]});
    res.status(201); sendSuccess(res,rows[0],"Dunning policy created inactive; independent approval is required",201);
  } catch(e){next(e);}
});

router.post("/admin/dunning-policies/:id/approve", authenticate, requirePersistedAccount, requirePlatformRole(writePlatformRoles), async (req:AuthenticatedRequest,res,next)=>{
  try {
    const {rows}=await getPostgresPool().query(
      `update commercial_dunning_policies set approved_by=$2
        where id=$1 and active=false and approved_by is null and created_by<>$2 returning *`,
      [req.params.id,req.user!.id]);
    if(!rows[0]) throw new AppError("Dunning policy cannot be self-approved or is not awaiting approval",409,"DUNNING_APPROVAL_CONFLICT");
    await audit({actor:req.user!.id,action:"dunning_policy.approved",resource:"dunning_policy",resourceId:req.params.id,ip:req.ip,after:{approvedBy:req.user!.id}});
    sendSuccess(res,rows[0],"Dunning policy independently approved");
  } catch(e){next(e);}
});

router.post("/admin/dunning-policies/:id/activate", authenticate, requirePersistedAccount, requirePlatformRole(writePlatformRoles), async (req:AuthenticatedRequest,res,next)=>{
  const client=await getPostgresPool().connect();
  try {
    await client.query("begin");
    const found=await client.query(`select id,currency,approved_by,active from commercial_dunning_policies where id=$1 for update`,[req.params.id]);
    if(!found.rows[0]) throw AppError.notFound("Dunning policy not found");
    if(!found.rows[0].approved_by) throw AppError.forbidden("Dunning policy requires independent approval before activation");
    await client.query(
      `update commercial_dunning_policies set active=false
        where coalesce(currency,'')=coalesce($1,'') and id<>$2`,
      [found.rows[0].currency,req.params.id]);
    const {rows}=await client.query(
      `update commercial_dunning_policies set active=true where id=$1 returning *`,[req.params.id]);
    await client.query("commit");
    await audit({actor:req.user!.id,action:"dunning_policy.activated",resource:"dunning_policy",resourceId:req.params.id,ip:req.ip,after:{active:true,currency:rows[0].currency}});
    sendSuccess(res,rows[0],"Dunning policy activated");
  } catch(e){await client.query("rollback").catch(()=>undefined);next(e);}
  finally{client.release();}
});

router.get("/admin/dunning/attempts", authenticate, requirePersistedAccount, requirePlatformRole(platformRoles), async (req:AuthenticatedRequest,res,next)=>{
  try {
    const status=String(req.query.status||"");
    const params:any[]=[];
    let where="";
    if(status&&["scheduled","initiated","succeeded","failed","cancelled"].includes(status)){params.push(status);where="where d.status=$1";}
    const {rows}=await getPostgresPool().query(
      `select d.id,d.organization_id,d.subscription_id,d.invoice_id,d.attempt_number,d.scheduled_for,
              d.status,d.last_error,d.completed_at,d.created_at,i.invoice_number,i.currency,
              i.total_minor-i.amount_paid_minor-i.credited_minor as due_minor
         from commercial_dunning_attempts d join commercial_invoices i on i.id=d.invoice_id
         ${where} order by d.scheduled_for desc limit 250`,params);
    sendSuccess(res,rows,"Dunning attempt history");
  } catch(e){next(e);}
});

router.get("/admin/tax-rules", authenticate, requirePersistedAccount, requirePlatformRole(platformRoles), async (_req:AuthenticatedRequest,res,next)=>{
  try { const {rows}=await getPostgresPool().query(`select id,country,region,currency,tax_code,tax_type,rate_basis_points,effective_from,effective_to,active,legal_reference,reviewed_by,created_by,created_at from commercial_tax_rules order by country,region,effective_from desc`); sendSuccess(res,rows); } catch(e){next(e);}
});
router.post("/admin/tax-rules", authenticate, requirePersistedAccount, requirePlatformRole(writePlatformRoles), async (req:AuthenticatedRequest,res,next)=>{
  try {
    const body=z.object({country:z.string().length(2).transform(v=>v.toUpperCase()),region:z.string().max(100).optional(),currency:z.string().length(3).transform(v=>v.toUpperCase()).optional(),taxCode:z.string().min(1).max(50),taxType:z.enum(["vat","gst","sales_tax","exempt","zero_rated","non_taxable"]),rateBasisPoints:z.number().int().min(0).max(10000),effectiveFrom:z.string().regex(/^\d{4}-\d{2}-\d{2}$/),effectiveTo:z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional(),legalReference:z.string().min(5).max(500)}).parse(req.body);
    if(["exempt","zero_rated","non_taxable"].includes(body.taxType)&&body.rateBasisPoints!==0) throw AppError.badRequest("Exempt, zero-rated and non-taxable rules must have a zero rate");
    const {rows}=await getPostgresPool().query(`insert into commercial_tax_rules(country,region,currency,tax_code,tax_type,rate_basis_points,effective_from,effective_to,legal_reference,created_by,active) values($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,false) returning *`,[body.country,body.region??null,body.currency??null,body.taxCode,body.taxType,body.rateBasisPoints,body.effectiveFrom,body.effectiveTo??null,body.legalReference,req.user!.id]);
    await audit({actor:req.user!.id,action:"tax_rule.created_inactive",resource:"tax_rule",resourceId:rows[0].id,ip:req.ip,after:rows[0]});
    res.status(201); sendSuccess(res,rows[0],"Tax rule saved inactive pending independent review",201);
  } catch(e){next(e);}
});
router.post("/admin/tax-rules/:id/activate", authenticate, requirePersistedAccount, requirePlatformRole(writePlatformRoles), async (req:AuthenticatedRequest,res,next)=>{
  try {
    const pool=getPostgresPool(); const prior=await pool.query(`select * from commercial_tax_rules where id=$1`,[req.params.id]);
    if(!prior.rows[0]) throw AppError.notFound("Tax rule not found");
    if(prior.rows[0].created_by===req.user!.id) throw AppError.forbidden("Tax rule creator cannot approve their own rule");
    const {rows}=await pool.query(`update commercial_tax_rules set active=true,reviewed_by=$2 where id=$1 and active=false returning *`,[req.params.id,req.user!.id]);
    if(!rows[0]) throw AppError.badRequest("Tax rule is already active or unavailable");
    await audit({actor:req.user!.id,action:"tax_rule.activated",resource:"tax_rule",resourceId:req.params.id,ip:req.ip,before:prior.rows[0],after:rows[0]});
    sendSuccess(res,rows[0],"Tax rule activated by independent reviewer");
  } catch(e){next(e);}
});
router.post("/admin/billing-profiles/:organizationId/tax-review", authenticate, requirePersistedAccount, requirePlatformRole(writePlatformRoles), async (req:AuthenticatedRequest,res,next)=>{
  try {
    const body=z.object({taxTreatment:z.enum(["taxable","exempt","zero_rated","non_taxable"]),reviewReference:z.string().min(5).max(200)}).parse(req.body);
    const {rows}=await getPostgresPool().query(`update commercial_billing_profiles set tax_treatment=$2,tax_review_reference=$3,updated_at=now() where organization_id=$1 returning id,organization_id,tax_treatment,tax_review_reference,updated_at`,[req.params.organizationId,body.taxTreatment,body.reviewReference]);
    if(!rows[0]) throw AppError.notFound("Billing profile not found");
    await audit({orgId:req.params.organizationId,actor:req.user!.id,action:"billing_profile.tax_reviewed",resource:"billing_profile",resourceId:rows[0].id,ip:req.ip,after:rows[0]});
    sendSuccess(res,rows[0],"Billing tax treatment recorded; invoice issuance still requires a matching active tax rule");
  } catch(e){next(e);}
});

router.get("/admin/providers", authenticate, requirePersistedAccount, requirePlatformRole(platformRoles), async (_req: AuthenticatedRequest,res,next)=>{
  try { const {rows}=await getPostgresPool().query(`select id,provider,display_name,environment,status,merchant_reference,callback_url,enabled,last_verified_at,created_at,updated_at from commercial_payment_providers order by provider,environment`); sendSuccess(res,rows); } catch(e){next(e);}
});
router.post("/admin/providers", authenticate, requirePersistedAccount, requirePlatformRole(writePlatformRoles), async (req:AuthenticatedRequest,res,next)=>{
  try {
    const body=z.object({provider:z.enum(["mpesa","stripe","bank","manual"]),displayName:z.string().min(2).max(100),environment:z.enum(["sandbox","production"]),merchantReference:z.string().max(120).optional(),callbackUrl:z.string().url().optional()}).parse(req.body);
    if(body.environment==="production") throw AppError.badRequest("Production provider onboarding is disabled until provider-specific security certification is complete");
    const {rows}=await getPostgresPool().query(`insert into commercial_payment_providers(provider,display_name,environment,status,merchant_reference,callback_url,created_by,enabled) values($1,$2,$3,'onboarding',$4,$5,$6,false) returning id,provider,display_name,environment,status,merchant_reference,callback_url,enabled,created_at`,[body.provider,body.displayName,body.environment,body.merchantReference??null,body.callbackUrl??null,req.user!.id]);
    await audit({actor:req.user!.id,action:"payment_provider.onboarding_created",resource:"payment_provider",resourceId:rows[0].id,ip:req.ip,after:rows[0]});
    res.status(201); sendSuccess(res,rows[0],"Provider onboarding record created; no credentials stored and no payment route enabled",201);
  } catch(e){next(e);}
});

router.post("/admin/providers/:id/credentials-ready", authenticate, requirePersistedAccount, requirePlatformRole(writePlatformRoles), async (req:AuthenticatedRequest,res,next)=>{
  try {
    const body=z.object({secretReference:z.string().min(8).max(300),callbackUrl:z.string().url()}).parse(req.body);
    if(new URL(body.callbackUrl).protocol!=="https:") throw AppError.badRequest("Provider callback URL must use HTTPS");
    const {rows}=await getPostgresPool().query(
      `update commercial_payment_providers set status='credentials_pending',credential_secret_ref=$2,
         callback_url=$3,updated_at=now()
        where id=$1 and environment='sandbox' and status='onboarding'
        returning id,provider,display_name,environment,status,callback_url`,
      [req.params.id,body.secretReference,body.callbackUrl]);
    if(!rows[0]) throw new AppError("Only a sandbox onboarding record created by another administrator can receive credential references",409,"PROVIDER_CREDENTIAL_REFERENCE_CONFLICT");
    await audit({actor:req.user!.id,action:"payment_provider.sandbox_credentials_referenced",resource:"payment_provider",resourceId:req.params.id,ip:req.ip,after:{status:"credentials_pending",callbackUrl:body.callbackUrl}});
    sendSuccess(res,rows[0],"Secret-manager reference recorded; secret values were not stored in the database");
  } catch(e){next(e);}
});

router.post("/admin/providers/:id/start-sandbox-testing", authenticate, requirePersistedAccount, requirePlatformRole(writePlatformRoles), async (req:AuthenticatedRequest,res,next)=>{
  try {
    const {rows}=await getPostgresPool().query(
      `update commercial_payment_providers set status='sandbox_testing',updated_at=now()
        where id=$1 and environment='sandbox' and status='credentials_pending'
          and credential_secret_ref is not null and callback_url is not null returning id,provider,environment,status`,
      [req.params.id]);
    if(!rows[0]) throw new AppError("Sandbox credentials and HTTPS callback reference must be configured first",409,"PROVIDER_SANDBOX_START_CONFLICT");
    await audit({actor:req.user!.id,action:"payment_provider.sandbox_testing_started",resource:"payment_provider",resourceId:req.params.id,ip:req.ip,after:rows[0]});
    sendSuccess(res,rows[0],"Sandbox testing marked as started; certification still requires independent evidence review");
  } catch(e){next(e);}
});

router.post("/admin/providers/:id/production-credentials-ready", authenticate, requirePersistedAccount, requirePlatformRole(writePlatformRoles), async (req:AuthenticatedRequest,res,next)=>{
  try {
    const body=z.object({secretReference:z.string().min(8).max(300),callbackUrl:z.string().url()}).parse(req.body);
    if(new URL(body.callbackUrl).protocol!=="https:") throw AppError.badRequest("Production callback URL must use HTTPS");
    const {rows}=await getPostgresPool().query(
      `update commercial_payment_providers set credential_secret_ref=$2,callback_url=$3,updated_at=now()
        where id=$1 and environment='production' and status='production_pending'
          and created_by=$4 and enabled=false returning id,provider,environment,status,callback_url`,
      [req.params.id,body.secretReference,body.callbackUrl,req.user!.id]);
    if(!rows[0]) throw new AppError("Production credential references can only be recorded by the production onboarding requester",409,"PROVIDER_PRODUCTION_CREDENTIAL_CONFLICT");
    await audit({actor:req.user!.id,action:"payment_provider.production_credentials_referenced",resource:"payment_provider",resourceId:req.params.id,ip:req.ip,after:{callbackUrl:body.callbackUrl}});
    sendSuccess(res,rows[0],"Production secret reference recorded; live activation still requires independent approval and release gates");
  } catch(e){next(e);}
});

router.post("/admin/providers/:id/certify-sandbox", authenticate, requirePersistedAccount, requirePlatformRole(writePlatformRoles), async (req:AuthenticatedRequest,res,next)=>{
  try {
    const body=z.object({
      testRunId:z.string().min(6).max(120),
      evidenceReference:z.string().min(8).max(500),
      verifiedCapabilities:z.array(z.enum(["checkout","callback_verification","status_query","refund","reversal","settlement_reconciliation"])).min(1),
      notes:z.string().min(20).max(2000),
    }).parse(req.body);
    const {rows}=await getPostgresPool().query(
      `update commercial_payment_providers set status='sandbox_certified',reviewed_by=$2,
         last_verified_at=now(),metadata=metadata||$3::jsonb,updated_at=now()
        where id=$1 and environment='sandbox' and status in ('sandbox_testing','credentials_pending')
          and created_by<>$2 returning id,provider,display_name,environment,status,reviewed_by,last_verified_at,metadata`,
      [req.params.id,req.user!.id,JSON.stringify({sandboxCertification:{testRunId:body.testRunId,evidenceReference:body.evidenceReference,verifiedCapabilities:body.verifiedCapabilities,notes:body.notes,certifiedAt:new Date().toISOString()}})]);
    if(!rows[0]) throw new AppError("Provider must be in sandbox testing and independently reviewed before certification",409,"PROVIDER_SANDBOX_CERTIFICATION_CONFLICT");
    await audit({actor:req.user!.id,action:"payment_provider.sandbox_certified",resource:"payment_provider",resourceId:req.params.id,ip:req.ip,after:{testRunId:body.testRunId,verifiedCapabilities:body.verifiedCapabilities}});
    sendSuccess(res,rows[0],"Sandbox certification recorded. Production remains disabled.");
  } catch(e){next(e);}
});

router.post("/admin/providers/:id/request-production", authenticate, requirePersistedAccount, requirePlatformRole(writePlatformRoles), async (req:AuthenticatedRequest,res,next)=>{
  try {
    const source=await getPostgresPool().query(
      `select * from commercial_payment_providers where id=$1 and environment='sandbox' and status='sandbox_certified' and reviewed_by is not null`,
      [req.params.id]);
    if(!source.rows[0]) throw new AppError("A separately certified sandbox provider is required before production onboarding",409,"PROVIDER_SANDBOX_NOT_CERTIFIED");
    if(String(source.rows[0].reviewed_by)===req.user!.id) throw AppError.forbidden("Production request must be raised by an administrator other than the sandbox certifier");
    const {rows}=await getPostgresPool().query(
      `insert into commercial_payment_providers(provider,display_name,environment,status,merchant_reference,callback_url,created_by,enabled,metadata)
       values($1,$2,'production','production_pending',$3,$4,$5,false,$6::jsonb)
       on conflict(provider,environment) do nothing returning id,provider,display_name,environment,status,enabled,created_at`,
      [source.rows[0].provider,source.rows[0].display_name,source.rows[0].merchant_reference,source.rows[0].callback_url,req.user!.id,
       JSON.stringify({sourceSandboxProviderId:source.rows[0].id,sandboxCertification:source.rows[0].metadata?.sandboxCertification||null})]);
    if(!rows[0]) throw new AppError("A production provider record already exists; review its current onboarding status",409,"PROVIDER_PRODUCTION_RECORD_EXISTS");
    await audit({actor:req.user!.id,action:"payment_provider.production_requested",resource:"payment_provider",resourceId:rows[0].id,ip:req.ip,after:{sourceSandboxProviderId:source.rows[0].id}});
    res.status(201); sendSuccess(res,rows[0],"Production provider onboarding requested; no live payment capability is enabled",201);
  } catch(e){next(e);}
});

router.post("/admin/providers/:id/approve-production", authenticate, requirePersistedAccount, requirePlatformRole(new Set(["super_admin"])), async (req:AuthenticatedRequest,res,next)=>{
  try {
    const body=z.object({approvalReference:z.string().min(8).max(300),notes:z.string().min(20).max(2000)}).parse(req.body);
    const {rows}=await getPostgresPool().query(
      `update commercial_payment_providers set status='active',reviewed_by=$2,last_verified_at=now(),
         metadata=metadata||$3::jsonb,enabled=false,updated_at=now()
        where id=$1 and environment='production' and status='production_pending' and created_by<>$2 and credential_secret_ref is not null and callback_url is not null
        returning id,provider,display_name,environment,status,enabled,reviewed_by,last_verified_at`,
      [req.params.id,req.user!.id,JSON.stringify({productionApproval:{approvalReference:body.approvalReference,notes:body.notes,approvedAt:new Date().toISOString()}})]);
    if(!rows[0]) throw new AppError("Production provider requires independent Super Admin approval and a pending onboarding record",409,"PROVIDER_PRODUCTION_APPROVAL_CONFLICT");
    await audit({actor:req.user!.id,action:"payment_provider.production_approved",resource:"payment_provider",resourceId:req.params.id,ip:req.ip,after:{status:"active",enabled:false}});
    sendSuccess(res,rows[0],"Production provider approved but not enabled. The global live-payment gate must be enabled separately.");
  } catch(e){next(e);}
});

router.post("/admin/providers/:id/enable-live", authenticate, requirePersistedAccount, requirePlatformRole(new Set(["super_admin"])), async (req:AuthenticatedRequest,res,next)=>{
  try {
    if(process.env.COMMERCIAL_LIVE_PAYMENTS_ENABLED!=="true") throw new AppError("Set COMMERCIAL_LIVE_PAYMENTS_ENABLED=true through the protected deployment environment only after all release gates pass",409,"LIVE_PAYMENT_RELEASE_GATE_CLOSED");
    const {rows}=await getPostgresPool().query(
      `update commercial_payment_providers set enabled=true,updated_at=now()
        where id=$1 and environment='production' and status='active' and reviewed_by is not null
          and last_verified_at is not null and created_by<>$2 returning id,provider,environment,status,enabled`,
      [req.params.id,req.user!.id]);
    if(!rows[0]) throw new AppError("Provider is not independently approved for production activation",409,"PROVIDER_LIVE_ENABLE_CONFLICT");
    await audit({actor:req.user!.id,action:"payment_provider.live_enabled",resource:"payment_provider",resourceId:req.params.id,ip:req.ip,after:{enabled:true}});
    sendSuccess(res,rows[0],"Provider enabled under the already-open global live-payment release gate");
  } catch(e){next(e);}
});

router.post("/admin/providers/:id/disable", authenticate, requirePersistedAccount, requirePlatformRole(new Set(["super_admin"])), async (req:AuthenticatedRequest,res,next)=>{
  try {
    const {rows}=await getPostgresPool().query(
      `update commercial_payment_providers set enabled=false,status='suspended',updated_at=now()
        where id=$1 returning id,provider,environment,status,enabled`,
      [req.params.id]);
    if(!rows[0]) throw AppError.notFound("Provider not found");
    await audit({actor:req.user!.id,action:"payment_provider.disabled",resource:"payment_provider",resourceId:req.params.id,ip:req.ip,after:rows[0]});
    sendSuccess(res,rows[0],"Payment provider disabled");
  } catch(e){next(e);}
});

router.get("/admin/customers", authenticate, requirePersistedAccount, async (req: AuthenticatedRequest, res, next) => {
  try { req.user!.id=await ensureCanonicalUser(req); if (!await hasPlatformRole(req.user!.id,new Set(["super_admin"]))) throw AppError.forbidden("Persisted Super Admin role required"); const limit=Math.min(Math.max(Number(req.query.limit)||50,1),200); const { rows }=await getPostgresPool().query(`select o.id as organization_id,o.name as organization_name,o.type,o.status,o.created_at,count(distinct m.user_id)::int as member_count,s.status as subscription_status,p.code as plan_code from organizations o left join organization_memberships m on m.organization_id=o.id left join subscriptions s on s.organization_id=o.id left join subscription_plans p on p.id=s.plan_id group by o.id,s.status,p.code order by o.created_at desc limit $1`,[limit]); sendSuccess(res,rows); } catch(e){next(e);} 
});

router.get("/catalog", async (_req, res, next) => {
  try { const { rows }=await getPostgresPool().query(`select id,code,name,description,price_minor,currency,billing_interval,interval_count,trial_days,limits,features,target_customer_types from subscription_plans where active=true and archived_at is null order by price_minor nulls first,name`); sendSuccess(res,rows,"Public plan catalogue"); } catch(e){next(e);}
});

// Stripe delivers a cryptographically signed event over the exact raw request bytes.
// M-Pesa STK callbacks are treated as untrusted hints and confirmed through Daraja's
// authenticated STK Query API before a financial state transition is accepted.
router.post("/webhooks/stripe", async (req:any,res,next)=>{
  try {
    if (!Buffer.isBuffer(req.body)) throw AppError.badRequest("Raw Stripe webhook body is required");
    const signature=String(req.headers["stripe-signature"]||"");
    const secret=process.env.STRIPE_WEBHOOK_SECRET;
    if(!secret) throw new AppError("Stripe webhook verification is not configured",503,"WEBHOOK_NOT_CONFIGURED");
    let event:any;
    try { event=verifyStripeWebhook(req.body,signature,secret); }
    catch { throw new AppError("Stripe webhook signature verification failed",400,"WEBHOOK_SIGNATURE_INVALID"); }
    const object=event.data?.object||{};
    const eventType=String(event.type||"");
    if (eventType==="refund.updated") {
      const refundId=String(object.metadata?.simtraceRefundId||"");
      if(refundId) {
        const pool=getPostgresPool();
        const refundLookup=await pool.query(
          `select r.id,r.amount_minor,r.currency,r.payment_attempt_id,r.organization_id,p.provider_transaction_id
             from commercial_refunds r join commercial_payment_attempts p on p.id=r.payment_attempt_id
            where r.id=$1 and p.provider='stripe'`,[refundId]);
        const refund=refundLookup.rows[0];
        if(refund) {
          const rawStatus=String(object.status||"");
          const nextStatus=rawStatus==="succeeded"?"completed":rawStatus==="failed"?"failed":"processing";
          const amountMatches=BigInt(object.amount||0)===BigInt(refund.amount_minor);
          const currencyMatches=String(object.currency||"").toUpperCase()===String(refund.currency).toUpperCase();
          const paymentIntentMatches=String(object.payment_intent||"")===String(refund.provider_transaction_id||"");
          await persistAndApplyProviderEvent({
            provider:"stripe",environment:event.livemode?"production":"sandbox",
            providerEventId:String(event.id),eventType,rawPayload:req.body,
            redactedPayload:{eventId:event.id,type:eventType,refundId,providerRefundId:object.id},
            signaturePresent:true,signatureVerified:true,paymentAttemptId:String(refund.payment_attempt_id),
            outcome:"pending",providerTransactionId:String(object.payment_intent||""),
            providerReference:String(object.id||""),
          });
          if(amountMatches&&currencyMatches&&paymentIntentMatches) {
            await pool.query(
              `update commercial_refunds set status=$2,provider_status=$3,provider_transaction_reference=$4,
                 provider_response=$5::jsonb,completed_at=case when $2='completed' then now() else completed_at end,
                 failure_code=case when $2='failed' then 'STRIPE_REFUND_FAILED' else null end,updated_at=now()
               where id=$1 and status in ('approved','processing')`,
              [refundId,nextStatus,rawStatus,String(object.id||""),JSON.stringify({eventId:event.id})],
            );
          } else {
            await pool.query(
              `update commercial_refunds set failure_code='STRIPE_REFUND_CORRELATION_MISMATCH',
                 provider_response=$2::jsonb,updated_at=now() where id=$1`,
              [refundId,JSON.stringify({eventId:event.id,amount:String(object.amount||""),currency:object.currency||null})],
            );
          }
        }
      }
      return res.status(200).json({received:true});
    }
    const supported=new Set(["checkout.session.completed","checkout.session.async_payment_succeeded",
      "checkout.session.async_payment_failed","checkout.session.expired","payment_intent.succeeded",
      "payment_intent.payment_failed"]);
    if(!supported.has(eventType)) return res.status(200).json({received:true,ignored:true});
    const metadata=object.metadata||{};
    const attemptId=String(metadata.paymentAttemptId||object.client_reference_id||"");
    if(!isUuid(attemptId)) return res.status(200).json({received:true,ignored:true,reason:"payment_attempt_metadata_missing"});
    let outcome:"succeeded"|"failed"|"pending"="pending";
    if(eventType==="checkout.session.completed" || eventType==="checkout.session.async_payment_succeeded") {
      outcome=object.payment_status==="paid" || eventType==="checkout.session.async_payment_succeeded" ? "succeeded" : "pending";
    } else if(eventType==="checkout.session.async_payment_failed" || eventType==="checkout.session.expired" || eventType==="payment_intent.payment_failed") outcome="failed";
    else if(eventType==="payment_intent.succeeded") outcome="succeeded";
    const result=await persistAndApplyProviderEvent({
      provider:"stripe",environment:event.livemode?"production":"sandbox",
      providerEventId:String(event.id),eventType,rawPayload:req.body,
      redactedPayload:{id:event.id,type:eventType,livemode:Boolean(event.livemode),paymentAttemptId:attemptId},
      signaturePresent:true,signatureVerified:true,paymentAttemptId:attemptId,outcome,
      providerTransactionId:String(object.payment_intent||object.id||""),
      providerReference:String(object.id||""),
      providerAmountMinor: outcome === "succeeded" ? BigInt(object.amount_total ?? object.amount_received ?? object.amount ?? -1) : null,
      providerCurrency: outcome === "succeeded" ? String(object.currency||"").toUpperCase() : null,
    });
    return res.status(200).json({received:true,duplicate:result.duplicate,status:result.status});
  } catch(e){next(e);}
});

router.post("/webhooks/mpesa", async (req:any,res,next)=>{
  try {
    if(!verifyMpesaCallbackToken(req.query?.callback_token)) throw new AppError("Daraja callback token verification failed",401,"WEBHOOK_CALLBACK_TOKEN_INVALID");
    const callback=req.body?.Body?.stkCallback;
    const checkoutId=String(callback?.CheckoutRequestID||"");
    if(!checkoutId) return res.status(200).json({ResultCode:0,ResultDesc:"Callback acknowledged; no checkout reference"});
    const pool=getPostgresPool();
    const attempt=await pool.query(
      `select id,provider_environment from commercial_payment_attempts
        where provider='mpesa' and provider_reference=$1 order by created_at desc limit 1`,[checkoutId]);
    if(!attempt.rows[0]) return res.status(200).json({ResultCode:0,ResultDesc:"Callback acknowledged; payment attempt not found"});
    // Safaricom callbacks are not treated as cryptographic signatures. Query Daraja
    // independently and only accept the query result as authoritative.
    const queried=await queryMpesaStk(checkoutId);
    if (queried.checkoutRequestId !== checkoutId) throw new AppError("Daraja status query reference did not match the callback", 409, "MPESA_CHECKOUT_REFERENCE_MISMATCH");
    const resultCode=queried.resultCode;
    const outcome: "succeeded"|"failed"|"pending" = resultCode===null ? "pending" : resultCode==="0" ? "succeeded" : "failed";
    const items=callback?.CallbackMetadata?.Item||[];
    const receipt=items.find((x:any)=>String(x.Name).toLowerCase()==="mpesareceiptnumber")?.Value;
    const callbackAmount=items.find((x:any)=>String(x.Name).toLowerCase()==="amount")?.Value;
    const amountMinor = callbackAmount == null || !Number.isSafeInteger(Number(callbackAmount))
      ? null : BigInt(String(callbackAmount)) * 100n;
    const raw=Buffer.isBuffer(req.rawBody)?req.rawBody:Buffer.from(JSON.stringify(req.body));
    const eventHash=crypto.createHash("sha256").update(raw).digest("hex").slice(0,16);
    const result=await persistAndApplyProviderEvent({
      provider:"mpesa",environment:attempt.rows[0].provider_environment||"sandbox",
      providerEventId:`${checkoutId}:${resultCode??"pending"}:${eventHash}`,
      eventType:`daraja.stk.${resultCode??"pending"}`,rawPayload:raw,
      redactedPayload:{checkoutRequestId:checkoutId,resultCode,resultDescription:queried.resultDescription,
        receiptNumber:receipt?String(receipt):undefined},
      signaturePresent:false,signatureVerified:true,paymentAttemptId:String(attempt.rows[0].id),outcome,
      providerTransactionId:outcome==="succeeded"&&receipt?String(receipt):null,
      providerReference:checkoutId,
      providerAmountMinor:amountMinor,
      providerCurrency:outcome === "succeeded" ? "KES" : null,
    });
    return res.status(200).json({ResultCode:0,ResultDesc:"Callback verified through Daraja status query",duplicate:result.duplicate});
  } catch(e){next(e);}
});

router.post("/webhooks/mpesa/reversal", async (req:any,res,next)=>{
  try {
    if(!verifyMpesaCallbackToken(req.query?.callback_token)) throw new AppError("Daraja reversal callback token verification failed",401,"WEBHOOK_CALLBACK_TOKEN_INVALID");
    const result=req.body?.Result||req.body?.Body?.Result||{};
    const conversation=String(result.OriginatorConversationID||result.ConversationID||"");
    const code=String(result.ResultCode??"");
    const params=result.ResultParameters?.ResultParameter||[];
    const transactionId=params.find((x:any)=>String(x.Key).toLowerCase()==="transactionid")?.Value;
    const amount=params.find((x:any)=>String(x.Key).toLowerCase()==="transactionamount")?.Value;
    if(!conversation) return res.status(200).json({ResultCode:0,ResultDesc:"Reversal callback acknowledged without conversation reference"});
    const pool=getPostgresPool();
    const found=await pool.query(
      `select r.id,r.amount_minor,r.provider_transaction_reference,r.payment_attempt_id,
                p.provider_transaction_id,p.provider_environment
         from commercial_refunds r join commercial_payment_attempts p on p.id=r.payment_attempt_id
        where p.provider='mpesa' and (r.provider_reference=$1 or r.provider_transaction_reference=$1)
          and r.status='processing' limit 1`,[conversation]);
    // Provider callbacks are only correlated; no money is considered returned until
    // the callback matches the approved amount and original receipt reference.
    if(found.rows[0]) {
      const refund=found.rows[0];
      const amountText=amount==null?null:String(amount);
      const reversalFacts=validateMpesaReversalFacts({
        resultCode:code,callbackAmountKes:amountText,expectedAmountMinor:BigInt(refund.amount_minor),
        callbackTransactionId:transactionId==null?null:String(transactionId),
        expectedTransactionId:refund.provider_transaction_id==null?null:String(refund.provider_transaction_id),
      });
      const raw=Buffer.isBuffer(req.rawBody)?req.rawBody:Buffer.from(JSON.stringify(req.body));
      const eventHash=crypto.createHash("sha256").update(raw).digest("hex").slice(0,16);
      await persistAndApplyProviderEvent({
        provider:"mpesa",environment:refund.provider_environment||"sandbox",
        providerEventId:`reversal:${conversation}:${code}:${eventHash}`,
        eventType:`daraja.reversal.${code}`,rawPayload:raw,
        redactedPayload:{conversationId:conversation,resultCode:code,resultDescription:result.ResultDesc||null,
          transactionId:transactionId?String(transactionId):null,amount:amountText},
        signaturePresent:false,signatureVerified:true,paymentAttemptId:String(refund.payment_attempt_id),
        outcome:"pending",providerTransactionId:refund.provider_transaction_id,
        providerReference:conversation,
      });
      if(reversalFacts.valid) {
        await pool.query(
          `update commercial_refunds set status='completed',provider_status='success',
             provider_transaction_reference=$3,provider_response=$2::jsonb,completed_at=now(),updated_at=now() where id=$1 and status='processing'`,
          [refund.id,JSON.stringify({conversationId:conversation,resultCode:code,transactionId:String(transactionId)}),String(transactionId)]);
      } else if(code!=="0") {
        await pool.query(
          `update commercial_refunds set status='failed',provider_status='failed',
             failure_code=$2,provider_response=$3::jsonb,updated_at=now()
           where id=$1 and status='processing'`,
          [refund.id,reversalFacts.code,
            JSON.stringify({conversationId:conversation,resultCode:code,resultDescription:result.ResultDesc||null})]);
      } else {
        // A success callback without an exact original receipt/amount match is
        // retained for manual reconciliation. Do not mark it refunded or failed.
        await pool.query(
          `update commercial_refunds set provider_status='unverified',failure_code=$2,
             provider_response=$3::jsonb,updated_at=now() where id=$1 and status='processing'`,
          [refund.id,reversalFacts.code,
            JSON.stringify({conversationId:conversation,resultCode:code,resultDescription:result.ResultDesc||null,
              callbackAmount:amountText,callbackTransactionId:transactionId?String(transactionId):null})]);
      }
    }
    return res.status(200).json({ResultCode:0,ResultDesc:"Reversal callback received"});
  } catch(e){next(e);}
});

router.use(authenticate, requirePersistedAccount);

// Time-bound, customer-approved, read-only support access is restricted to
// commercial billing data. It never grants access to location, family or evidence.
router.post("/support-access/request", requirePlatformRole(new Set(["customer_support", "super_admin"])), async (req: AuthenticatedRequest, res, next) => {
  const client = await getPostgresPool().connect();
  try {
    const body = z.object({
      organizationId: z.string().uuid(),
      purpose: z.string().min(10).max(500),
      scope: z.array(z.enum(["billing_summary", "invoices", "subscription", "payments"])).min(1).max(4),
    }).parse(req.body);
    const expiresAt = new Date(Date.now() + 30 * 60 * 1000);
    await client.query("begin");
    const orgExists = await client.query(`select id from organizations where id=$1 and status='active'`, [body.organizationId]);
    if (!orgExists.rows[0]) throw AppError.notFound("Active customer organization not found");
    const { rows } = await client.query(
      `insert into commercial_support_access_requests
        (organization_id,requester_user_id,purpose,scope,access_mode,status,expires_at)
       values($1,$2,$3,$4,'read_only','requested',$5) returning id,organization_id,purpose,scope,access_mode,status,requested_at,expires_at`,
      [body.organizationId, req.user!.id, body.purpose, body.scope, expiresAt],
    );
    await client.query(
      `insert into commercial_audit_events(organization_id,actor_user_id,action,resource_type,resource_id,after_state,ip_address)
       values($1,$2,'support_access.requested','support_access',$3,$4::jsonb,$5::inet)`,
      [body.organizationId, req.user!.id, rows[0].id, JSON.stringify({ scope: body.scope, expiresAt }), req.ip ?? null],
    );
    await client.query("commit");
    res.status(201);
    sendSuccess(res, rows[0], "Customer approval required before any support billing access is available", 201);
  } catch (e) {
    await client.query("rollback").catch(() => undefined);
    next(e);
  } finally { client.release(); }
});

router.post("/support-access/:id/approve", async (req: AuthenticatedRequest, res, next) => {
  try {
    req.user!.id = await ensureCanonicalUser(req);
    const membership = await getPostgresPool().query(
      `select lower(r.name) as role from commercial_support_access_requests a
       join organization_memberships m on m.organization_id=a.organization_id and m.user_id=$2 and m.status='active'
       join roles r on r.id=m.role_id where a.id=$1`,
      [req.params.id, req.user!.id],
    );
    if (!membership.rows.some((row: any) => ["owner", "admin", "institution_admin"].includes(String(row.role)))) {
      throw AppError.forbidden("An active organization owner or administrator must approve support access");
    }
    const client = await getPostgresPool().connect();
    try {
      await client.query("begin");
      const request = await client.query(`select * from commercial_support_access_requests where id=$1 for update`, [req.params.id]);
      const item = request.rows[0];
      if (!item) throw AppError.notFound("Support access request not found");
      if (item.requester_user_id === req.user!.id) throw AppError.forbidden("Requester cannot approve their own support access");
      if (item.status !== "requested" || new Date(item.expires_at).getTime() <= Date.now()) throw AppError.badRequest("Support access request is no longer eligible for approval");
      const { rows } = await client.query(
        `update commercial_support_access_requests
            set status='active',approver_user_id=$2,approved_at=now(),starts_at=now(),customer_visible_at=now()
          where id=$1 and status='requested' returning id,organization_id,scope,access_mode,status,starts_at,expires_at`,
        [req.params.id, req.user!.id],
      );
      await client.query(
        `insert into commercial_audit_events(organization_id,actor_user_id,action,resource_type,resource_id,after_state,ip_address)
         values($1,$2,'support_access.approved','support_access',$3,$4::jsonb,$5::inet)`,
        [item.organization_id, req.user!.id, req.params.id, JSON.stringify({ scope: item.scope, expiresAt: item.expires_at }), req.ip ?? null],
      );
      await client.query("commit");
      sendSuccess(res, rows[0], "Read-only commercial support access approved for a maximum of 30 minutes");
    } catch (e) {
      await client.query("rollback").catch(() => undefined);
      throw e;
    } finally { client.release(); }
  } catch (e) { next(e); }
});

router.post("/support-access/:id/revoke", async (req: AuthenticatedRequest, res, next) => {
  try {
    req.user!.id = await ensureCanonicalUser(req);
    const { rows } = await getPostgresPool().query(
      `update commercial_support_access_requests a
          set status='revoked',revoked_at=now()
        where a.id=$1 and a.status='active'
          and exists (select 1 from organization_memberships m join roles r on r.id=m.role_id
                       where m.organization_id=a.organization_id and m.user_id=$2 and m.status='active'
                         and lower(r.name) in ('owner','admin','institution_admin'))
        returning a.id,a.organization_id,a.status,a.revoked_at`,
      [req.params.id, req.user!.id],
    );
    if (!rows[0]) throw AppError.notFound("Active support access request not found or you cannot revoke it");
    await audit({ orgId: rows[0].organization_id, actor: req.user!.id, action: "support_access.revoked", resource: "support_access", resourceId: req.params.id, ip: req.ip, after: rows[0] });
    sendSuccess(res, rows[0], "Support access revoked");
  } catch (e) { next(e); }
});

router.get("/support-access/:id/billing-summary", requirePlatformRole(new Set(["customer_support", "super_admin"])), async (req: AuthenticatedRequest, res, next) => {
  try {
    const pool = getPostgresPool();
    const { rows } = await pool.query(
      `select id,organization_id,scope,status,starts_at,expires_at
         from commercial_support_access_requests
        where id=$1 and requester_user_id=$2 and status='active'
          and starts_at <= now() and expires_at > now()`,
      [req.params.id, req.user!.id],
    );
    const access = rows[0];
    if (!access) throw AppError.forbidden("Approved and active support access is required");
    const scope = new Set<string>(access.scope || []);
    const data: Record<string, unknown> = {};
    if (scope.has("billing_summary") || scope.has("subscription")) {
      const subscription = await pool.query(
        `select s.status,s.billing_interval,s.quantity,s.current_period_start,s.current_period_end,p.code as plan_code,p.name as plan_name
           from subscriptions s join subscription_plans p on p.id=s.plan_id where s.organization_id=$1`,
        [access.organization_id],
      );
      data.subscription = subscription.rows[0] || null;
    }
    if (scope.has("billing_summary") || scope.has("invoices")) {
      const invoices = await pool.query(
        `select id,invoice_number,status,currency,total_minor,amount_paid_minor,due_at,issued_at
           from commercial_invoices where organization_id=$1 order by created_at desc limit 50`,
        [access.organization_id],
      );
      data.invoices = invoices.rows;
    }
    if (scope.has("billing_summary") || scope.has("payments")) {
      const payments = await pool.query(
        `select id,provider,status,amount_minor,currency,created_at,updated_at
           from commercial_payment_attempts where organization_id=$1 order by created_at desc limit 50`,
        [access.organization_id],
      );
      data.payments = payments.rows;
    }
    await audit({ orgId: access.organization_id, actor: req.user!.id, action: "support_access.billing_data_viewed", resource: "support_access", resourceId: req.params.id, ip: req.ip, after: { scope: [...scope] } });
    sendSuccess(res, { accessExpiresAt: access.expires_at, readOnly: true, data }, "Time-limited commercial billing data retrieved");
  } catch (e) { next(e); }
});

org.use(resolveOrganizationContext);

// Public-to-authenticated plan catalogue; price is integer minor units.
org.get("/plans", async (_req: AuthenticatedRequest, res, next) => {
  try {
    const { rows } = await getPostgresPool().query(`select id,code,name,description,price_minor,currency,billing_interval,interval_count,trial_days,limits,features,target_customer_types from subscription_plans where active=true and archived_at is null order by price_minor nulls first,name`);
    sendSuccess(res, rows, "Available plans retrieved");
  } catch (e) { next(e); }
});

org.get("/subscription", async (req: AuthenticatedRequest, res, next) => {
  try {
    const { rows } = await getPostgresPool().query(
      `select s.*,p.code as plan_code,
              coalesce(v.snapshot->>'name',p.name) as plan_name,
              coalesce((v.snapshot->>'priceMinor')::bigint,p.price_minor) as price_minor,
              coalesce(v.snapshot->>'currency',p.currency) as currency,
              coalesce(v.snapshot->>'billingInterval',p.billing_interval) as billing_interval,
              coalesce(v.snapshot->'limits',p.limits) as limits,
              coalesce(v.snapshot->'features',p.features) as features,
              v.version_number as plan_version_number
         from subscriptions s join subscription_plans p on p.id=s.plan_id
         left join commercial_plan_versions v on v.id=s.plan_version_id
        where s.organization_id=$1`, [req.user!.organizationId]
    );
    const sub = rows[0] ?? null;
    if (!sub) return sendSuccess(res, { status: "none", plan: "free", source: "no_subscription_record" }, "Subscription status retrieved");
    const entitlements = await getPostgresPool().query(`select feature_key,enabled,quantity,expires_at from license_entitlements where organization_id=$1 order by feature_key`, [req.user!.organizationId]);
    sendSuccess(res, { ...sub, entitlements: entitlements.rows }, "Subscription retrieved");
  } catch (e) { next(e); }
});

org.post("/subscription/select", async (req: AuthenticatedRequest, res, next) => {
  const client=await getPostgresPool().connect();
  try {
    const body=z.object({planId:z.string().uuid(),idempotencyKey:z.string().min(12).max(128),promotionCode:z.string().trim().min(3).max(40).optional()}).parse(req.body);
    await client.query("begin");
    const orgRow=await client.query(`select type,status from organizations where id=$1`,[req.user!.organizationId]);
    if(!orgRow.rows[0] || orgRow.rows[0].status!=="active") throw AppError.forbidden("Organization is not active");
    const plan=await client.query(`select * from subscription_plans where id=$1 and active=true and archived_at is null for share`,[body.planId]);
    if(!plan.rows[0]) throw AppError.notFound("Plan not found or unavailable");
    const p=plan.rows[0];
    const eligible=(p.target_customer_types||[]).length===0 || p.target_customer_types.includes(orgRow.rows[0].type);
    if(!eligible) throw AppError.forbidden("This plan is not available to this organization type");
    const current=await client.query(`select s.id,s.status,s.plan_id,p.price_minor as current_price_minor from subscriptions s join subscription_plans p on p.id=s.plan_id where s.organization_id=$1`,[req.user!.organizationId]);
    if(current.rows[0]?.plan_id===p.id && ["active","trialing"].includes(current.rows[0].status)) throw AppError.badRequest("This plan is already active for the organization");
    const currentStatus=current.rows[0]?.status||"";
    const currentActive=["active","trialing"].includes(currentStatus);
    const currentIsFree=current.rows[0] && BigInt(current.rows[0].current_price_minor||0)===0n;
    if(currentStatus==="past_due" || (currentActive && (!currentIsFree || BigInt(p.price_minor||0)===0n))) throw new AppError("Immediate paid-plan changes are not enabled until proration and customer-authorisation workflows are certified. Existing subscription was not changed.",409,"PLAN_CHANGE_REQUIRES_REVIEW");
    if(p.price_minor===null || p.price_minor===undefined) throw new AppError("This plan requires a reviewed custom contract and quotation",409,"CUSTOM_PLAN_QUOTE_REQUIRED");
    if(BigInt(p.price_minor)===0n) {
      if(body.promotionCode) throw AppError.badRequest("Discount codes cannot be applied to a free plan");
      const prior=await client.query(`select id,new_state from commercial_subscription_events where organization_id=$1 and idempotency_key=$2`,[req.user!.organizationId,body.idempotencyKey]);
      if(prior.rows[0]) {
        if(prior.rows[0].new_state?.planId!==p.id) throw new AppError("Idempotency key was already used for a different plan selection",409,"IDEMPOTENCY_CONFLICT");
        await client.query("commit"); return sendSuccess(res,{subscriptionEventId:prior.rows[0].id,alreadyProcessed:true},"Free plan selection already processed");
      }
      const sub=await client.query(`insert into subscriptions(organization_id,plan_id,plan_version_id,status,billing_interval,quantity,current_period_start,current_period_end) values($1,$2,$3,'active',$4,1,now(),now()+case when $4='yearly' then interval '1 year' else interval '1 month' end) on conflict(organization_id) do update set plan_id=excluded.plan_id,plan_version_id=excluded.plan_version_id,status='active',billing_interval=excluded.billing_interval,current_period_start=now(),current_period_end=excluded.current_period_end,updated_at=now() returning *`,[req.user!.organizationId,p.id,p.current_version_id||null,p.billing_interval||"monthly"]);
      await client.query(`update license_entitlements set enabled=false,quantity=null,source='subscription_plan_replaced' where organization_id=$1`,[req.user!.organizationId]);
      if(p.current_version_id) {
        const version=await client.query(`select snapshot from commercial_plan_versions where id=$1 and plan_id=$2`,[p.current_version_id,p.id]);
        for(const entitlement of version.rows[0]?.snapshot?.entitlements||[]) {
          await client.query(
            `insert into license_entitlements(organization_id,feature_key,enabled,quantity,source)
             values($1,$2,$3,$4,'subscription_plan')
             on conflict(organization_id,feature_key) do update set enabled=excluded.enabled,quantity=excluded.quantity,source=excluded.source`,
            [req.user!.organizationId,entitlement.featureKey,Boolean(entitlement.enabled),entitlement.quantity??null]);
        }
      } else {
        await client.query(`insert into license_entitlements(organization_id,feature_key,enabled,quantity,source) select $1,feature_key,enabled,quantity,'subscription_plan' from commercial_plan_entitlements where plan_id=$2 on conflict(organization_id,feature_key) do update set enabled=excluded.enabled,quantity=excluded.quantity,source=excluded.source`,[req.user!.organizationId,p.id]);
      }
      const ev=await client.query(`insert into commercial_subscription_events(organization_id,subscription_id,event_type,actor_user_id,previous_state,new_state,idempotency_key) values($1,$2,'free_plan_activated',$3,$4::jsonb,$5::jsonb,$6) returning id`,[req.user!.organizationId,sub.rows[0].id,req.user!.id,JSON.stringify(current.rows[0]||{}),JSON.stringify({planId:p.id,planCode:p.code,status:"active"}),body.idempotencyKey]);
      await client.query("commit");
      await audit({orgId:req.user!.organizationId,actor:req.user!.id,action:"subscription.free_plan_activated",resource:"subscription",resourceId:sub.rows[0].id,ip:req.ip,after:{planCode:p.code}});
      return sendSuccess(res,{subscription:sub.rows[0],eventId:ev.rows[0].id},"Free plan activated",201);
    }
    const priorInvoice=await client.query(
      `select * from commercial_invoices where organization_id=$1 and idempotency_key=$2`,
      [req.user!.organizationId,body.idempotencyKey]);
    if(priorInvoice.rows[0]) {
      const prior=priorInvoice.rows[0];
      const savedPromotion=String(prior.billing_snapshot?.promotion?.code||"");
      if(prior.billing_snapshot?.planId!==p.id || savedPromotion!==(body.promotionCode||"").toUpperCase()) {
        throw new AppError("Idempotency key was already used for a different plan or promotion",409,"IDEMPOTENCY_CONFLICT");
      }
      await client.query("commit");
      return sendSuccess(res,{invoice:prior,subscriptionActivated:false,alreadyProcessed:true},"Existing subscription invoice returned");
    }
    if(!current.rows[0]) throw new AppError("The organization has no canonical subscription record to anchor a paid invoice. Contact support before retrying.",409,"SUBSCRIPTION_ANCHOR_MISSING");
    const periodStart=new Date();
    let periodEnd:Date|null=null;
    if(p.billing_interval==="monthly"||p.billing_interval==="yearly") {
      periodEnd=calculateNextBillingPeriodEnd(periodStart,p.billing_interval,Number(p.interval_count||1));
    }
    const subtotalMinor=BigInt(p.price_minor);
    let discountMinor=0n;
    let promotion:any=null;
    if(body.promotionCode) {
      const promoResult=await client.query(
        `select * from commercial_promotions where code=$1 for update`,
        [body.promotionCode.toUpperCase()]);
      promotion=promoResult.rows[0];
      const now=new Date();
      if(!promotion || !promotion.active || !promotion.approved_by ||
         new Date(promotion.starts_at)>now || new Date(promotion.ends_at)<=now) {
        throw AppError.badRequest("Promotion code is invalid, inactive or outside its redemption window");
      }
      if((promotion.eligible_plan_codes||[]).length&&!(promotion.eligible_plan_codes as string[]).some((code:string)=>code.toLowerCase()===String(p.code).toLowerCase())) throw AppError.badRequest("Promotion is not valid for this plan");
      if((promotion.eligible_customer_types||[]).length&&!promotion.eligible_customer_types.includes(orgRow.rows[0].type)) throw AppError.badRequest("Promotion is not valid for this customer type");
      if(promotion.currency&&String(promotion.currency).toUpperCase()!==String(p.currency).toUpperCase()) throw AppError.badRequest("Promotion currency does not match the selected plan");
      if(subtotalMinor<BigInt(promotion.minimum_invoice_minor||0)) throw AppError.badRequest("Invoice does not meet the promotion minimum");
      if(promotion.max_redemptions!=null&&Number(promotion.redemption_count)>=Number(promotion.max_redemptions)) throw AppError.badRequest("Promotion redemption limit has been reached");
      const customerRedemptions=await client.query(
        `select count(*)::int as total from commercial_coupon_redemptions where promotion_id=$1 and organization_id=$2`,
        [promotion.id,req.user!.organizationId]);
      if(Number(customerRedemptions.rows[0].total)>=Number(promotion.max_per_organization||1)) throw AppError.badRequest("This organization has reached the promotion redemption limit");
      if(promotion.first_purchase_only) {
        const priorPaid=await client.query(
          `select 1 from commercial_payment_attempts where organization_id=$1 and status='succeeded' limit 1`,
          [req.user!.organizationId]);
        if(priorPaid.rows[0]) throw AppError.badRequest("This promotion is limited to first-time paying customers");
      }
      const discountValue=BigInt(promotion.discount_value);
      discountMinor=promotion.discount_type==="percent"
        ? (subtotalMinor*discountValue+50n)/100n : discountValue;
      if(promotion.max_discount_minor!=null&&discountMinor>BigInt(promotion.max_discount_minor)) discountMinor=BigInt(promotion.max_discount_minor);
      if(discountMinor>subtotalMinor) discountMinor=subtotalMinor;
    }
    const taxableSubtotal=subtotalMinor-discountMinor;
    const tax=await calculateTaxForInvoice(client,req.user!.organizationId!,taxableSubtotal,String(p.currency).toUpperCase());
    const totalMinor=taxableSubtotal+tax.taxMinor;
    const promotionSnapshot=promotion?{
      id:promotion.id,code:String(promotion.code),discountType:promotion.discount_type,
      discountValue:String(promotion.discount_value),discountMinor:discountMinor.toString(),
      currency:p.currency,stackable:Boolean(promotion.stackable),
      trialExtensionDays:Number(promotion.trial_extension_days||0),
    }:null;
    if(periodEnd&&promotionSnapshot?.trialExtensionDays) periodEnd=new Date(periodEnd.getTime()+promotionSnapshot.trialExtensionDays*86400000);
    const invoiceNumber=`ST-${new Date().toISOString().slice(0,10).replace(/-/g,"")}-${crypto.randomBytes(4).toString("hex").toUpperCase()}`;
    let invoice=await client.query(`insert into commercial_invoices(organization_id,subscription_id,plan_version_id,invoice_number,status,currency,period_start,period_end,subtotal_minor,discount_minor,tax_minor,total_minor,due_at,issued_at,created_by,billing_snapshot,idempotency_key) values($1,$2,$3,$4,'issued',$5,$6,$7,$8,$9,$10,$11,now()+interval '7 days',now(),$12,$13::jsonb,$14) on conflict(organization_id,idempotency_key) where idempotency_key is not null do nothing returning *`,[req.user!.organizationId,current.rows[0].id,p.current_version_id||null,invoiceNumber,p.currency,periodStart,periodEnd,subtotalMinor.toString(),discountMinor.toString(),tax.taxMinor.toString(),totalMinor.toString(),req.user!.id,JSON.stringify({planId:p.id,planVersionId:p.current_version_id||null,planCode:p.code,planName:p.name,billingInterval:p.billing_interval,intervalCount:p.interval_count,periodStart:periodStart.toISOString(),nextPeriodEnd:periodEnd?.toISOString()||null,tax,promotion:promotionSnapshot}),body.idempotencyKey]);
    if(!invoice.rows[0]) {
      invoice=await client.query(`select * from commercial_invoices where organization_id=$1 and idempotency_key=$2`,[req.user!.organizationId,body.idempotencyKey]);
      if(!invoice.rows[0] || invoice.rows[0].billing_snapshot?.planId!==p.id ||
         String(invoice.rows[0].billing_snapshot?.promotion?.code||"")!==(body.promotionCode||"").toUpperCase()) {
        throw new AppError("Idempotency key was already used for a different plan or promotion",409,"IDEMPOTENCY_CONFLICT");
      }
    } else {
      await client.query(`insert into commercial_invoice_items(invoice_id,description,quantity,unit_amount_minor,line_amount_minor,metadata) values($1,$2,1,$3,$3,$4::jsonb)`,[invoice.rows[0].id,`${p.name} subscription (${p.billing_interval||"period"})`,p.price_minor,JSON.stringify({promotion:promotionSnapshot})]);
      if(promotion) {
        await client.query(
          `insert into commercial_coupon_redemptions
            (promotion_id,organization_id,invoice_id,discount_minor,currency,promotion_snapshot,redeemed_by)
           values($1,$2,$3,$4,$5,$6::jsonb,$7)`,
          [promotion.id,req.user!.organizationId,invoice.rows[0].id,discountMinor.toString(),p.currency,JSON.stringify(promotionSnapshot),req.user!.id]);
        await client.query(`update commercial_promotions set redemption_count=redemption_count+1,updated_at=now() where id=$1`,[promotion.id]);
      }
    }
    await client.query("commit");
    await audit({orgId:req.user!.organizationId,actor:req.user!.id,action:"subscription.plan_invoice_issued",resource:"invoice",resourceId:invoice.rows[0].id,ip:req.ip,after:{planCode:p.code,invoiceNumber}});
    return sendSuccess(res,{invoice:invoice.rows[0],subscriptionActivated:false,paymentProviderStatus:"not_configured",message:"Pay the issued invoice after a payment provider is configured and certified. No subscription entitlement has been activated."},"Subscription invoice issued",201);
  } catch(e){await client.query("rollback").catch(()=>undefined);next(e);} finally{client.release();}
});

org.get("/device-limit", async (req:AuthenticatedRequest,res,next)=>{
  try {
    const [devices,subscription]=await Promise.all([repositories.device.list(req.user!.organizationId!,500),getPostgresPool().query(`select p.code,coalesce(v.snapshot->'limits',p.limits) as limits from subscriptions s join subscription_plans p on p.id=s.plan_id left join commercial_plan_versions v on v.id=s.plan_version_id where s.organization_id=$1 and s.status in ('active','trialing')`,[req.user!.organizationId])]);
    const totalAllowed=Number(subscription.rows[0]?.limits?.devices??1);
    sendSuccess(res,{slotsUsed:devices.length,totalAllowed,slotsRemaining:Math.max(0,totalAllowed-devices.length),canAdd:devices.length<totalAllowed,plan:subscription.rows[0]?.code||"free"});
  } catch(e){next(e);}
});

org.get("/invoices", async (req: AuthenticatedRequest, res, next) => {
  try {
    const { rows } = await getPostgresPool().query(`select id,invoice_number,status,currency,subtotal_minor,discount_minor,tax_minor,total_minor,amount_paid_minor,credited_minor,due_at,issued_at,paid_at,period_start,period_end,created_at from commercial_invoices where organization_id=$1 order by created_at desc limit 100`, [req.user!.organizationId]);
    sendSuccess(res, rows, "Invoices retrieved");
  } catch (e) { next(e); }
});

org.get("/invoices/:id", async (req: AuthenticatedRequest, res, next) => {
  try {
    const pool = getPostgresPool();
    const { rows } = await pool.query(`select * from commercial_invoices where id=$1 and organization_id=$2`, [req.params.id, req.user!.organizationId]);
    if (!rows[0]) throw AppError.notFound("Invoice not found");
    const items = await pool.query(`select description,quantity,unit_amount_minor,line_amount_minor,metadata from commercial_invoice_items where invoice_id=$1 order by id`, [req.params.id]);
    sendSuccess(res, { ...rows[0], items: items.rows }, "Invoice retrieved");
  } catch (e) { next(e); }
});

org.get("/invoices/:id/pdf", async (req:AuthenticatedRequest,res,next)=>{
  try {
    const pool=getPostgresPool();
    const invoice=await pool.query(
      `select id,invoice_number from commercial_invoices where id=$1 and organization_id=$2`,
      [req.params.id,req.user!.organizationId]);
    if(!invoice.rows[0]) throw AppError.notFound("Invoice not found");
    let doc=await pool.query(
      `select id from commercial_invoice_documents where invoice_id=$1 and organization_id=$2 order by document_version desc limit 1`,
      [req.params.id,req.user!.organizationId]);
    if(!doc.rows[0]) {
      const generated=await generateInvoicePdf(req.user!.organizationId!,req.params.id,req.user!.id);
      doc={rows:[{id:generated.id}],rowCount:1} as any;
    }
    const stored=await getPrivateDocumentStream(req.user!.organizationId!,String(doc.rows[0].id));
    res.setHeader("Content-Type","application/pdf");
    res.setHeader("Content-Disposition",`attachment; filename="${String(invoice.rows[0].invoice_number).replace(/[^A-Za-z0-9_-]/g,"_")}.pdf"`);
    res.setHeader("Cache-Control","private, no-store, max-age=0");
    Readable.from(stored.stream).pipe(res);
  } catch(e){next(e);}
});

org.get("/credit-notes", async (req:AuthenticatedRequest,res,next)=>{
  try {
    const {rows}=await getPostgresPool().query(
      `select cn.id,cn.credit_note_number,cn.invoice_id,i.invoice_number,cn.amount_minor,cn.currency,cn.reason,cn.created_at,
              exists(select 1 from commercial_invoice_documents d where d.credit_note_id=cn.id and d.organization_id=cn.organization_id) as pdf_available
         from commercial_credit_notes cn
         join commercial_invoices i on i.id=cn.invoice_id and i.organization_id=cn.organization_id
        where cn.organization_id=$1 order by cn.created_at desc limit 100`,
      [req.user!.organizationId]);
    sendSuccess(res,rows,"Organization credit notes");
  } catch(e){next(e);}
});

org.get("/credit-notes/:id/pdf", async (req:AuthenticatedRequest,res,next)=>{
  try {
    const pool=getPostgresPool();
    let doc=await pool.query(
      `select id from commercial_invoice_documents where credit_note_id=$1 and organization_id=$2 order by document_version desc limit 1`,
      [req.params.id,req.user!.organizationId]);
    if(!doc.rows[0]) {
      const generated=await generateCreditNotePdf(req.user!.organizationId!,req.params.id,req.user!.id);
      doc={rows:[{id:generated.id}],rowCount:1} as any;
    }
    const stored=await getPrivateDocumentStream(req.user!.organizationId!,String(doc.rows[0].id));
    res.setHeader("Content-Type","application/pdf");
    res.setHeader("Content-Disposition",`attachment; filename="credit-note-${String(req.params.id).slice(0,8)}.pdf"`);
    res.setHeader("Cache-Control","private, no-store, max-age=0");
    Readable.from(stored.stream).pipe(res);
  } catch(e){next(e);}
});

org.post("/admin/invoices/:id/send-pdf", requireCommercialWrite, async (req:AuthenticatedRequest,res,next)=>{
  try {
    const invoice=await getPostgresPool().query(
      `select id from commercial_invoices where id=$1 and organization_id=$2`,[req.params.id,req.user!.organizationId]);
    if(!invoice.rows[0]) throw AppError.notFound("Invoice not found");
    const existing=await getPostgresPool().query(
      `select id from commercial_invoice_documents where invoice_id=$1 and organization_id=$2 order by document_version desc limit 1`,
      [req.params.id,req.user!.organizationId]);
    if(!existing.rows[0]) await generateInvoicePdf(req.user!.organizationId!,req.params.id,req.user!.id);
    const queued=await queueInvoicePdfEmail(req.user!.organizationId!,req.params.id,req.user!.id);
    sendSuccess(res,queued,"Invoice PDF delivery queued; delivery status is tracked separately");
  } catch(e){next(e);}
});

org.post("/payments/:id/refresh", async (req:AuthenticatedRequest,res,next)=>{
  try {
    const {rows}=await getPostgresPool().query(
      `select id,provider,provider_reference,provider_environment,status
         from commercial_payment_attempts where id=$1 and organization_id=$2`,
      [req.params.id,req.user!.organizationId]);
    const attempt=rows[0];
    if(!attempt) throw AppError.notFound("Payment attempt not found");
    if(attempt.status==="succeeded"||attempt.status==="failed"||attempt.status==="cancelled") {
      sendSuccess(res,attempt,"Payment attempt is already in a terminal state"); return;
    }
    if(!attempt.provider_reference) {
      sendSuccess(res,attempt,"Provider has not returned a queryable transaction reference yet"); return;
    }
    let outcome:"succeeded"|"failed"|"pending"="pending";
    let eventId="";
    let eventType="";
    let rawPayload:Buffer;
    let providerTransactionId:string|null=null;
    let providerAmountMinor:bigint|null=null;
    let providerCurrency:string|null=null;
    if(attempt.provider==="mpesa") {
      const query=await queryMpesaStk(String(attempt.provider_reference));
      outcome=query.resultCode===null?"pending":query.resultCode==="0"?"succeeded":"failed";
      eventId=`status-query:${attempt.provider_reference}:${query.resultCode??"pending"}`;
      eventType="daraja.stk.status_query";
      rawPayload=Buffer.from(JSON.stringify(query, (_key,value) => typeof value === "bigint" ? value.toString() : value));
      providerTransactionId=null;
      // Daraja STK Query confirms the checkout result but does not return the
      // settlement amount/receipt metadata needed to independently reconcile it.
      // A successful status query alone therefore cannot settle an invoice.
    } else if(attempt.provider==="stripe") {
      const query=await retrieveStripeCheckout(String(attempt.provider_reference));
      outcome=query.paymentStatus==="paid"?"succeeded":query.status==="expired"?"failed":"pending";
      eventId=`status-query:${query.id}:${query.paymentStatus}:${query.status}`;
      eventType="stripe.checkout.status_query";
      rawPayload=Buffer.from(JSON.stringify(query, (_key,value) => typeof value === "bigint" ? value.toString() : value));
      providerTransactionId=query.paymentIntentId||null;
      providerAmountMinor=query.amountTotal;
      providerCurrency=query.currency;
    } else {
      throw new AppError("Status enquiry is not configured for this payment provider",503,"PROVIDER_STATUS_QUERY_UNAVAILABLE");
    }
    const applied=await persistAndApplyProviderEvent({
      provider:attempt.provider,environment:attempt.provider_environment,
      providerEventId:eventId,eventType,rawPayload,
      redactedPayload:{provider:attempt.provider,providerReference:attempt.provider_reference,outcome},
      signaturePresent:false,signatureVerified:true,paymentAttemptId:String(attempt.id),outcome,
      providerTransactionId,providerReference:String(attempt.provider_reference),
      providerAmountMinor,providerCurrency,
    });
    const refreshed=await getPostgresPool().query(
      `select id,provider,status,amount_minor,currency,provider_reference,provider_transaction_id,updated_at
         from commercial_payment_attempts where id=$1 and organization_id=$2`,
      [attempt.id,req.user!.organizationId]);
    sendSuccess(res,{...refreshed.rows[0],providerQueryApplied:applied.applied||false},"Provider status query completed");
  } catch(e){next(e);}
});

org.get("/payments", async (req: AuthenticatedRequest, res, next) => {
  try {
    const { rows } = await getPostgresPool().query(`select id,invoice_id,provider,status,amount_minor,currency,provider_reference,provider_transaction_id,created_at,updated_at from commercial_payment_attempts where organization_id=$1 order by created_at desc limit 100`, [req.user!.organizationId]);
    sendSuccess(res, rows, "Payment attempts retrieved");
  } catch (e) { next(e); }
});

org.get("/billing-profile", async (req:AuthenticatedRequest,res,next)=>{
  try { const {rows}=await getPostgresPool().query(`select id,organization_id,legal_name,billing_email,phone,address,tax_identifier,tax_treatment,updated_at from commercial_billing_profiles where organization_id=$1`,[req.user!.organizationId]); sendSuccess(res,rows[0]??null,"Billing profile retrieved"); } catch(e){next(e);}
});

org.put("/billing-profile", async (req: AuthenticatedRequest, res, next) => {
  try {
    const body = z.object({ legalName: z.string().max(200).optional(), billingEmail: z.string().email().optional(), phone: z.string().max(40).optional(), address: z.record(z.string(), z.unknown()).optional(), taxIdentifier: z.string().max(80).optional() }).parse(req.body);
    const { rows } = await getPostgresPool().query(
      `insert into commercial_billing_profiles(organization_id,legal_name,billing_email,phone,address,tax_identifier)
       values($1,$2,$3,$4,$5::jsonb,$6)
       on conflict(organization_id) do update set legal_name=excluded.legal_name,billing_email=excluded.billing_email,phone=excluded.phone,address=excluded.address,tax_identifier=excluded.tax_identifier,updated_at=now()
       returning id,organization_id,legal_name,billing_email,phone,address,tax_identifier,tax_treatment,updated_at`,
      [req.user!.organizationId, body.legalName ?? null, body.billingEmail ?? null, body.phone ?? null, JSON.stringify(body.address ?? {}), body.taxIdentifier ?? null]
    );
    await audit({ orgId: req.user!.organizationId, actor: req.user!.id, action: "billing_profile.updated", resource: "billing_profile", resourceId: rows[0].id, ip: req.ip, after: rows[0] });
    sendSuccess(res, rows[0], "Billing profile saved");
  } catch (e) { next(e); }
});

// A checkout request creates a durable payment attempt before contacting a provider.
// Only a provider-verified callback/query can settle the invoice or unlock paid access.
org.post("/checkout", async (req: AuthenticatedRequest, res, next) => {
  try {
    const body = z.object({
      invoiceId: z.string().uuid(),
      provider: z.enum(["sandbox", "mpesa", "stripe", "bank"]),
      idempotencyKey: z.string().min(12).max(128),
      phone: z.string().min(8).max(20).optional(),
    }).parse(req.body);
    const pool = getPostgresPool();
    const invoice = await pool.query(
      `select id,total_minor-amount_paid_minor-credited_minor as due_minor,currency,status
         from commercial_invoices where id=$1 and organization_id=$2`,
      [body.invoiceId, req.user!.organizationId],
    );
    if (!invoice.rows[0]) throw AppError.notFound("Invoice not found");
    const due = BigInt(invoice.rows[0].due_minor);
    if (due <= 0n || !["issued", "partially_paid", "overdue"].includes(invoice.rows[0].status)) {
      throw AppError.badRequest("Invoice is not payable");
    }
    if (body.provider === "bank") {
      throw new AppError("No bank has been selected and certified. Bank transfer initiation remains unavailable; do not send funds to an unverified account.", 503, "BANK_PROVIDER_NOT_CONFIGURED");
    }
    if (body.provider === "mpesa" && !body.phone) throw AppError.badRequest("A verified Kenyan mobile number is required for M-Pesa STK Push");
    const provider = body.provider;
    let { rows } = await pool.query(
      `insert into commercial_payment_attempts
        (organization_id,invoice_id,provider,status,amount_minor,currency,idempotency_key,initiated_by,provider_environment)
       values($1,$2,$3,'initiated',$4,$5,$6,$7,'sandbox')
       on conflict(organization_id,idempotency_key) do nothing
       returning id,invoice_id,status,amount_minor,currency,provider,provider_reference,provider_checkout_url,provider_environment,created_at`,
      [req.user!.organizationId, body.invoiceId, provider, due.toString(), invoice.rows[0].currency, body.idempotencyKey, req.user!.id],
    );
    if (!rows[0]) {
      const prior = await pool.query(
        `select id,invoice_id,status,amount_minor,currency,provider,provider_reference,provider_checkout_url,provider_environment,created_at
           from commercial_payment_attempts where organization_id=$1 and idempotency_key=$2`,
        [req.user!.organizationId, body.idempotencyKey],
      );
      const priorAttempt = prior.rows[0];
      if (!priorAttempt || String(priorAttempt.invoice_id) !== body.invoiceId ||
          BigInt(priorAttempt.amount_minor) !== due || priorAttempt.currency !== invoice.rows[0].currency ||
          priorAttempt.provider !== provider) {
        throw new AppError("Idempotency key was already used for a different payment request", 409, "IDEMPOTENCY_CONFLICT");
      }
      rows = prior.rows;
      sendSuccess(res, {
        ...rows[0], checkoutUrl: rows[0].provider_checkout_url || null,
        message: "Existing payment attempt returned. No second provider request was initiated.",
      }, "Existing payment attempt");
      return;
    }
    const attempt = rows[0];
    await audit({
      orgId: req.user!.organizationId, actor: req.user!.id, action: "payment_attempt.created",
      resource: "payment_attempt", resourceId: attempt.id, ip: req.ip,
      after: { provider, status: "initiated", invoiceId: body.invoiceId, amountMinor: due.toString() },
    });

    if (provider === "sandbox") {
      sendSuccess(res, {
        ...attempt, testMode: true,
        message: "Sandbox attempt created. No real payment was collected and no subscription entitlement was changed.",
      }, "Sandbox payment attempt created", 201);
      return;
    }

    try {
      if (provider === "mpesa") {
        const mpesaEnvironment=(process.env.MPESA_ENV||"sandbox").toLowerCase()==="production"?"production":"sandbox";
        await assertProductionProviderApproval("mpesa",mpesaEnvironment);
        const result = await initiateMpesaStkPush({
          paymentAttemptId: attempt.id, organizationId: req.user!.organizationId!,
          invoiceId: body.invoiceId, amountMinor: due, currency: invoice.rows[0].currency,
          phone: body.phone!,
        });
        const updated = await pool.query(
          `update commercial_payment_attempts set status='pending',provider_reference=$2,
             provider_environment=$3,provider_metadata=$4::jsonb,updated_at=now()
           where id=$1 returning id,status,provider,provider_reference,provider_environment,created_at`,
          [attempt.id,result.providerReference,result.environment,JSON.stringify({merchantRequestId:result.merchantRequestId})],
        );
        sendSuccess(res,{...updated.rows[0],message:"M-Pesa STK prompt accepted. Payment remains pending until Daraja status verification confirms settlement."},"M-Pesa payment initiated",201);
        return;
      }
      if (provider === "stripe") {
        const stripeEnvironment=String(process.env.STRIPE_SECRET_KEY||"").startsWith("sk_live_")?"production":"sandbox";
        await assertProductionProviderApproval("stripe",stripeEnvironment);
        const result = await createStripeCheckout({
          paymentAttemptId:attempt.id,organizationId:req.user!.organizationId!,
          invoiceId:body.invoiceId,amountMinor:due,currency:invoice.rows[0].currency,
        });
        const updated = await pool.query(
          `update commercial_payment_attempts set status='pending',provider_reference=$2,
             provider_checkout_url=$3,provider_environment=$4,updated_at=now()
           where id=$1 returning id,status,provider,provider_reference,provider_environment,created_at`,
          [attempt.id,result.providerReference,result.checkoutUrl,result.environment],
        );
        sendSuccess(res,{...updated.rows[0],checkoutUrl:result.checkoutUrl,message:"Stripe hosted checkout created. Payment remains pending until a signed webhook confirms settlement."},"Card checkout initiated",201);
        return;
      }
    } catch (providerError) {
      const retryable = providerError instanceof ProviderRequestError && providerError.retryable;
      await pool.query(
        `update commercial_payment_attempts set status=$2,failure_code=$3,failure_message=$4,updated_at=now() where id=$1 and status='initiated'`,
        [attempt.id,retryable?"pending":"failed",
          providerError instanceof ProviderConfigurationError ? providerError.code : "PROVIDER_INITIATION_FAILED",
          String(providerError instanceof Error ? providerError.message : "Provider initiation failed").slice(0,240)],
      );
      throw providerError;
    }
  } catch (e) { next(e); }
});

// Organization-scoped billing staff operations.
org.get("/admin/invoices", requireCommercialAdmin, async (req: AuthenticatedRequest, res, next) => {
  try {
    const { rows } = await getPostgresPool().query(`select id,invoice_number,status,currency,total_minor,amount_paid_minor,credited_minor,due_at,created_at from commercial_invoices where organization_id=$1 order by created_at desc limit 250`, [req.user!.organizationId]);
    sendSuccess(res, rows);
  } catch (e) { next(e); }
});

org.post("/admin/invoices", requireCommercialWrite, async (req: AuthenticatedRequest, res, next) => {
  const client = await getPostgresPool().connect();
  try {
    const body = z.object({ currency: z.string().length(3).transform(v => v.toUpperCase()), dueAt: z.string().datetime(), description: z.string().min(1).max(300), quantity: z.number().positive().max(10000).default(1), unitAmountMinor: z.number().int().positive().max(Number.MAX_SAFE_INTEGER) }).parse(req.body);
    await client.query("begin");
    const invoiceNumber = `ST-${new Date().toISOString().slice(0,10).replace(/-/g,"")}-${crypto.randomBytes(4).toString("hex").toUpperCase()}`;
    if(new Date(body.dueAt).getTime()<=Date.now()) throw AppError.badRequest("Invoice due date must be in the future");
    const lineMinor = calculateLineAmountMinor(BigInt(body.unitAmountMinor), body.quantity);
    if (lineMinor > BigInt(Number.MAX_SAFE_INTEGER)) throw AppError.badRequest("Invoice amount exceeds supported limit");
    const tax=await calculateTaxForInvoice(client,req.user!.organizationId!,lineMinor,body.currency);
    const totalMinor=lineMinor+tax.taxMinor;
    const created = await client.query(
      `insert into commercial_invoices(organization_id,invoice_number,status,currency,subtotal_minor,tax_minor,total_minor,due_at,issued_at,created_by,billing_snapshot)
       values($1,$2,'issued',$3,$4,$5,$6,$7,now(),$8,$9::jsonb) returning *`,
      [req.user!.organizationId, invoiceNumber, body.currency, lineMinor.toString(), tax.taxMinor.toString(), totalMinor.toString(), body.dueAt, req.user!.id, JSON.stringify({tax})]
    );
    await client.query(`insert into commercial_invoice_items(invoice_id,description,quantity,unit_amount_minor,line_amount_minor) values($1,$2,$3,$4,$5)`, [created.rows[0].id, body.description, body.quantity, body.unitAmountMinor, lineMinor.toString()]);
    await client.query("commit");
    await audit({ orgId: req.user!.organizationId, actor: req.user!.id, action: "invoice.issued", resource: "invoice", resourceId: created.rows[0].id, ip: req.ip, after: { invoiceNumber, totalMinor: lineMinor.toString(), currency: body.currency } });
    res.status(201); sendSuccess(res, created.rows[0], "Invoice issued", 201);
  } catch (e) { await client.query("rollback").catch(() => undefined); next(e); }
  finally { client.release(); }
});

org.get("/admin/reconciliation/exceptions", requireCommercialAdmin, async (req: AuthenticatedRequest, res, next) => {
  try {
    const { rows } = await getPostgresPool().query(`select id,run_id,exception_type,internal_reference,provider_reference,expected_minor,observed_minor,currency,status,assigned_to,resolution_note,created_at from commercial_reconciliation_exceptions where organization_id=$1 order by created_at desc limit 200`, [req.user!.organizationId]);
    sendSuccess(res, rows);
  } catch (e) { next(e); }
});

org.post("/admin/refunds", requireCommercialWrite, async (req: AuthenticatedRequest, res, next) => {
  const client=await getPostgresPool().connect();
  try {
    const body=z.object({paymentAttemptId:z.string().uuid(),amountMinor:z.number().int().positive().max(Number.MAX_SAFE_INTEGER),currency:z.string().length(3),reason:z.string().min(5).max(500)}).parse(req.body);
    await client.query("begin");
    const payment=await client.query(
      `select id,amount_minor,currency,status from commercial_payment_attempts
        where id=$1 and organization_id=$2 for update`,
      [body.paymentAttemptId,req.user!.organizationId]);
    if(!payment.rows[0]) throw AppError.notFound("Payment attempt not found");
    if(payment.rows[0].status!=="succeeded") throw AppError.badRequest("Only verified successful payments can be refunded");
    if(payment.rows[0].currency!==body.currency.toUpperCase()) throw AppError.badRequest("Refund currency does not match the captured payment");
    const prior=await client.query(
      `select coalesce(sum(amount_minor),0)::text as total from commercial_refunds
        where payment_attempt_id=$1 and status in ('requested','approved','processing','completed')`,
      [body.paymentAttemptId]);
    if(BigInt(prior.rows[0].total)+BigInt(body.amountMinor)>BigInt(payment.rows[0].amount_minor)) {
      throw new AppError("Refunds exceed the original payment amount",409,"REFUND_LIMIT_EXCEEDED");
    }
    const {rows}=await client.query(
      `insert into commercial_refunds(organization_id,payment_attempt_id,amount_minor,currency,reason,requested_by)
       values($1,$2,$3,$4,$5,$6) returning *`,
      [req.user!.organizationId,body.paymentAttemptId,body.amountMinor,body.currency.toUpperCase(),body.reason,req.user!.id]);
    await client.query(
      `insert into commercial_audit_events(organization_id,actor_user_id,action,resource_type,resource_id,after_state,ip_address)
       values($1,$2,'refund.requested','refund',$3,$4::jsonb,$5::inet)`,
      [req.user!.organizationId,req.user!.id,rows[0].id,JSON.stringify({amountMinor:body.amountMinor,currency:body.currency.toUpperCase()}),req.ip??null]);
    await client.query("commit");
    res.status(201); sendSuccess(res,rows[0],"Refund request submitted for independent approval",201);
  } catch(e) {
    await client.query("rollback").catch(()=>undefined);
    next(e);
  } finally { client.release(); }
});

org.post("/admin/refunds/:id/approve", requireCommercialWrite, async (req: AuthenticatedRequest, res, next) => {
  const pool=getPostgresPool();
  const client=await pool.connect();
  let refund:any;
  let payment:any;
  try {
    await client.query("begin");
    const found=await client.query(
      `select r.*,p.provider,p.provider_transaction_id,p.currency as payment_currency,p.status as payment_status
         from commercial_refunds r join commercial_payment_attempts p on p.id=r.payment_attempt_id
        where r.id=$1 and r.organization_id=$2 for update of r,p`,
      [req.params.id,req.user!.organizationId],
    );
    refund=found.rows[0];
    if(!refund) throw AppError.notFound("Refund request not found");
    if(refund.requested_by===req.user!.id) throw AppError.forbidden("Refund requester cannot approve their own request");
    if(refund.status!=="requested") throw AppError.badRequest("Refund is not awaiting approval");
    if(refund.payment_status!=="succeeded") throw AppError.badRequest("Original payment is no longer in a refundable settled state");
    if(refund.currency!==refund.payment_currency) throw AppError.badRequest("Refund currency does not match the original payment");
    const idempotencyKey=`simtrace-refund-${refund.id}`;
    const updated=await client.query(
      `update commercial_refunds set status='processing',approved_by=$2,idempotency_key=$3,
         execution_attempts=execution_attempts+1,updated_at=now()
       where id=$1 and status='requested' returning *`,
      [refund.id,req.user!.id,idempotencyKey],
    );
    if(!updated.rows[0]) throw new AppError("Refund state changed before approval",409,"REFUND_STATE_CONFLICT");
    refund=updated.rows[0];
    payment={provider:found.rows[0].provider,provider_transaction_id:found.rows[0].provider_transaction_id};
    await client.query("commit");
  } catch(e) {
    await client.query("rollback").catch(()=>undefined);
    next(e); return;
  } finally { client.release(); }

  try {
    let providerResult:any;
    if(payment.provider==="stripe") {
      if(!payment.provider_transaction_id) throw new ProviderConfigurationError("Verified Stripe PaymentIntent reference is missing");
      providerResult=await refundStripePayment({
        paymentIntentId:String(payment.provider_transaction_id),amountMinor:BigInt(refund.amount_minor),
        idempotencyKey:String(refund.idempotency_key),reason:String(refund.reason),refundId:String(refund.id),
      });
      const completed=providerResult.status==="succeeded";
      const {rows}=await pool.query(
        `update commercial_refunds set status=$2,provider_reference=$3,provider_transaction_reference=$3,
           provider_status=$4,provider_response=$5::jsonb,executed_at=now(),
           completed_at=case when $2='completed' then now() else completed_at end,updated_at=now()
         where id=$1 returning *`,
        [refund.id,completed?"completed":"processing",providerResult.providerReference,
          providerResult.rawStatus||"pending",JSON.stringify({status:providerResult.status})],
      );
      await audit({orgId:req.user!.organizationId,actor:req.user!.id,action:completed?"refund.provider_completed":"refund.provider_processing",resource:"refund",resourceId:refund.id,ip:req.ip,after:{provider:"stripe",providerReference:providerResult.providerReference,status:rows[0].status}});
      sendSuccess(res,rows[0],completed?"Provider refund completed":"Provider accepted refund; final status awaits signed provider event");
      return;
    }
    if(payment.provider==="mpesa") {
      if(!payment.provider_transaction_id) throw new ProviderConfigurationError("Verified M-Pesa receipt reference is missing; reversal cannot be initiated");
      providerResult=await reverseMpesaTransaction({
        transactionId:String(payment.provider_transaction_id),amountMinor:BigInt(refund.amount_minor),remarks:String(refund.reason),
        occasion:`SIMTRACE refund ${String(refund.id).slice(0,12)}`,
      });
      const {rows}=await pool.query(
        `update commercial_refunds set status='processing',provider_reference=$2,
           provider_transaction_reference=$3,provider_status='accepted',provider_response=$4::jsonb,
           executed_at=now(),updated_at=now() where id=$1 returning *`,
        [refund.id,providerResult.providerReference,providerResult.conversationId,JSON.stringify({responseDescription:providerResult.responseDescription})],
      );
      await audit({orgId:req.user!.organizationId,actor:req.user!.id,action:"refund.provider_reversal_submitted",resource:"refund",resourceId:refund.id,ip:req.ip,after:{provider:"mpesa",providerReference:providerResult.providerReference,status:"processing"}});
      sendSuccess(res,rows[0],"Daraja accepted the reversal request. Funds are not considered refunded until provider result verification and reconciliation complete");
      return;
    }
    throw new ProviderConfigurationError("Refund execution is unavailable for this payment provider");
  } catch(e) {
    const retryable=e instanceof ProviderRequestError && e.retryable;
    await pool.query(
      `update commercial_refunds set status=$4,failure_code=$2,provider_response=$3::jsonb,updated_at=now()
        where id=$1 and status='processing'`,
      [refund.id,e instanceof ProviderConfigurationError?e.code:"PROVIDER_REFUND_EXECUTION_FAILED",
        JSON.stringify({message:String(e instanceof Error?e.message:"Provider refund failed").slice(0,200),retryable}),
        retryable?"processing":"failed"],
    ).catch(()=>undefined);
    next(e);
  }
});

// Import provider settlement evidence and match it against the immutable internal
// payment ledger. Imports never rewrite payment attempts or mark payments paid.
org.post("/admin/reconciliation/import", requireCommercialWrite, async (req: AuthenticatedRequest, res, next) => {
  const client = await getPostgresPool().connect();
  try {
    const body = z.object({
      provider: z.enum(["mpesa", "stripe", "bank", "manual"]),
      environment: z.enum(["sandbox", "production"]),
      rows: z.array(z.object({
        statementReference: z.string().min(1).max(160),
        providerTransactionId: z.string().max(160).optional(),
        providerReference: z.string().max(160).optional(),
        amountMinor: z.number().int().positive().max(Number.MAX_SAFE_INTEGER),
        currency: z.string().length(3).transform(v => v.toUpperCase()),
        transactionStatus: z.string().min(1).max(60),
        occurredAt: z.string().datetime().optional(),
      })).min(1).max(500),
    }).parse(req.body);
    if (body.rows.some(row => !row.providerTransactionId && !row.providerReference)) {
      throw AppError.badRequest("Each settlement row must contain a provider transaction ID or provider reference");
    }
    await client.query("begin");
    const run = await client.query(
      `insert into commercial_reconciliation_runs(provider,started_by,status,summary)
       values($1,$2,'running',$3::jsonb) returning id`,
      [body.provider, req.user!.id, JSON.stringify({ organizationId: req.user!.organizationId, environment: body.environment, importedRows: body.rows.length })],
    );
    let matched = 0, unmatched = 0, amountMismatch = 0, currencyMismatch = 0, duplicates = 0;
    for (const row of body.rows) {
      const inserted = await client.query(
        `insert into commercial_provider_settlement_rows
          (organization_id,provider,environment,statement_reference,provider_transaction_id,provider_reference,
           amount_minor,currency,transaction_status,occurred_at,imported_by,metadata)
         values($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,'{}'::jsonb)
         on conflict(organization_id,provider,environment,statement_reference) do nothing
         returning id`,
        [req.user!.organizationId, body.provider, body.environment, row.statementReference,
          row.providerTransactionId ?? null, row.providerReference ?? null, row.amountMinor,
          row.currency, row.transactionStatus, row.occurredAt ?? null, req.user!.id],
      );
      if (!inserted.rows[0]) { duplicates += 1; continue; }

      const payment = await client.query(
        `select id,amount_minor,currency,provider,status
           from commercial_payment_attempts
          where organization_id=$1 and provider=$2
            and (($3::text is not null and provider_transaction_id=$3)
              or ($4::text is not null and provider_reference=$4))
          order by created_at desc limit 2`,
        [req.user!.organizationId, body.provider, row.providerTransactionId ?? null, row.providerReference ?? null],
      );
      if (payment.rows.length !== 1) {
        unmatched += 1;
        await client.query(
          `insert into commercial_reconciliation_exceptions
            (run_id,organization_id,exception_type,internal_reference,provider_reference,observed_minor,currency)
           values($1,$2,$3,$4,$5,$6,$7)`,
          [run.rows[0].id, req.user!.organizationId,
            payment.rows.length > 1 ? "ambiguous_payment_match" : "unmatched_provider_transaction",
            row.providerTransactionId ?? null, row.providerReference ?? row.statementReference,
            row.amountMinor, row.currency],
        );
        continue;
      }
      const attempt = payment.rows[0];
      const providerSucceeded = ["success", "succeeded", "completed", "paid"].includes(row.transactionStatus.trim().toLowerCase());
      const internalSucceeded = String(attempt.status).toLowerCase() === "succeeded";
      const matchStatus = !providerSucceeded || !internalSucceeded
        ? "status_mismatch"
        : classifySettlementMatch({
            expectedMinor: attempt.amount_minor,
            expectedCurrency: String(attempt.currency),
            observedMinor: row.amountMinor,
            observedCurrency: row.currency,
          });
      const amountOk = BigInt(attempt.amount_minor) === BigInt(row.amountMinor);
      const currencyOk = String(attempt.currency).toUpperCase() === row.currency;
      await client.query(
        `update commercial_provider_settlement_rows
            set matched_payment_attempt_id=$2,match_status=$3
          where id=$1`,
        [inserted.rows[0].id, attempt.id, matchStatus],
      );
      if (matchStatus === "matched") matched += 1;
      else {
        if (matchStatus === "amount_mismatch") amountMismatch += 1;
        if (matchStatus === "currency_mismatch") currencyMismatch += 1;
        await client.query(
          `insert into commercial_reconciliation_exceptions
            (run_id,organization_id,exception_type,internal_reference,provider_reference,expected_minor,observed_minor,currency)
           values($1,$2,$3,$4,$5,$6,$7,$8)`,
          [run.rows[0].id, req.user!.organizationId, matchStatus, attempt.id,
            row.providerReference ?? row.statementReference, attempt.amount_minor, row.amountMinor, row.currency],
        );
      }
    }
    const summary = { imported: body.rows.length, matched, unmatched, amountMismatch, currencyMismatch, duplicates };
    await client.query(
      `update commercial_reconciliation_runs set status='completed',completed_at=now(),summary=$2::jsonb where id=$1`,
      [run.rows[0].id, JSON.stringify({ ...summary, organizationId: req.user!.organizationId, environment: body.environment })],
    );
    await client.query(
      `insert into commercial_audit_events(organization_id,actor_user_id,action,resource_type,resource_id,after_state,ip_address)
       values($1,$2,'reconciliation.statement_imported','reconciliation_run',$3,$4::jsonb,$5::inet)`,
      [req.user!.organizationId, req.user!.id, run.rows[0].id, JSON.stringify(summary), req.ip ?? null],
    );
    await client.query("commit");
    sendSuccess(res, { runId: run.rows[0].id, ...summary }, "Settlement evidence imported; unmatched items require investigation", 201);
  } catch (e) {
    await client.query("rollback").catch(() => undefined);
    next(e);
  } finally {
    client.release();
  }
});

// Credit notes are issued only after an independent approval. Original invoices
// remain immutable and the credit note is an append-only financial record.
org.post("/admin/invoices/:id/credit-notes", requireCommercialWrite, async (req: AuthenticatedRequest, res, next) => {
  const client = await getPostgresPool().connect();
  try {
    const body = z.object({
      amountMinor: z.number().int().positive().max(Number.MAX_SAFE_INTEGER),
      currency: z.string().length(3).transform(v => v.toUpperCase()),
      reason: z.string().min(5).max(500),
    }).parse(req.body);
    await client.query("begin");
    const invoice = await client.query(
      `select id,total_minor,currency,status from commercial_invoices where id=$1 and organization_id=$2 for update`,
      [req.params.id, req.user!.organizationId],
    );
    if (!invoice.rows[0]) throw AppError.notFound("Invoice not found");
    if (invoice.rows[0].currency !== body.currency) throw AppError.badRequest("Credit note currency must match the original invoice");
    if (["draft", "void"].includes(invoice.rows[0].status)) throw AppError.badRequest("This invoice cannot be credited");
    const [issued, pending] = await Promise.all([
      client.query(`select coalesce(sum(amount_minor),0)::text as total from commercial_credit_notes where invoice_id=$1`, [req.params.id]),
      client.query(`select coalesce(sum(amount_minor),0)::text as total from commercial_credit_note_approvals where invoice_id=$1 and status='requested'`, [req.params.id]),
    ]);
    if (BigInt(issued.rows[0].total) + BigInt(pending.rows[0].total) + BigInt(body.amountMinor) > BigInt(invoice.rows[0].total_minor)) {
      throw new AppError("Credit note requests cannot exceed the original invoice total", 409, "CREDIT_NOTE_LIMIT_EXCEEDED");
    }
    const { rows } = await client.query(
      `insert into commercial_credit_note_approvals
        (organization_id,invoice_id,amount_minor,currency,reason,requested_by)
       values($1,$2,$3,$4,$5,$6) returning *`,
      [req.user!.organizationId, req.params.id, body.amountMinor, body.currency, body.reason, req.user!.id],
    );
    await client.query(
      `insert into commercial_audit_events(organization_id,actor_user_id,action,resource_type,resource_id,after_state,ip_address)
       values($1,$2,'credit_note.requested','credit_note_approval',$3,$4::jsonb,$5::inet)`,
      [req.user!.organizationId, req.user!.id, rows[0].id, JSON.stringify({ amountMinor: body.amountMinor, currency: body.currency }), req.ip ?? null],
    );
    await client.query("commit");
    res.status(201);
    sendSuccess(res, rows[0], "Credit note submitted for independent approval", 201);
  } catch (e) {
    await client.query("rollback").catch(() => undefined);
    next(e);
  } finally {
    client.release();
  }
});

org.post("/admin/credit-notes/:approvalId/approve", requireCommercialWrite, async (req: AuthenticatedRequest, res, next) => {
  const client = await getPostgresPool().connect();
  try {
    await client.query("begin");
    const approval = await client.query(
      `select * from commercial_credit_note_approvals
        where id=$1 and organization_id=$2 for update`,
      [req.params.approvalId, req.user!.organizationId],
    );
    const request = approval.rows[0];
    if (!request) throw AppError.notFound("Credit note request not found");
    if (request.requested_by === req.user!.id) throw AppError.forbidden("Credit note requester cannot approve their own request");
    if (request.status !== "requested") throw AppError.badRequest("Credit note request is not awaiting approval");
    const invoice = await client.query(
      `select id,total_minor,currency from commercial_invoices where id=$1 and organization_id=$2 for update`,
      [request.invoice_id, req.user!.organizationId],
    );
    if (!invoice.rows[0] || invoice.rows[0].currency !== request.currency) throw AppError.badRequest("Original invoice is unavailable or currency has changed");
    const [credited, pending] = await Promise.all([
      client.query(`select coalesce(sum(amount_minor),0)::text as total from commercial_credit_notes where invoice_id=$1`, [request.invoice_id]),
      client.query(`select coalesce(sum(amount_minor),0)::text as total from commercial_credit_note_approvals where invoice_id=$1 and status='requested' and id<>$2`, [request.invoice_id, request.id]),
    ]);
    if (BigInt(credited.rows[0].total) + BigInt(pending.rows[0].total) + BigInt(request.amount_minor) > BigInt(invoice.rows[0].total_minor)) {
      throw new AppError("Approved credit notes cannot exceed the original invoice total", 409, "CREDIT_NOTE_LIMIT_EXCEEDED");
    }
    const noteNumber = `CN-${new Date().toISOString().slice(0,10).replace(/-/g,"")}-${crypto.randomBytes(5).toString("hex").toUpperCase()}`;
    const note = await client.query(
      `insert into commercial_credit_notes(organization_id,invoice_id,credit_note_number,amount_minor,currency,reason,issued_by)
       values($1,$2,$3,$4,$5,$6,$7) returning *`,
      [req.user!.organizationId, request.invoice_id, noteNumber, request.amount_minor, request.currency, request.reason, req.user!.id],
    );
    await client.query(
      `update commercial_credit_note_approvals set status='issued',credit_note_id=$2,decided_by=$3,decided_at=now() where id=$1`,
      [request.id, note.rows[0].id, req.user!.id],
    );
    const creditTotal = await client.query(
      `select coalesce(sum(amount_minor),0)::text as total from commercial_credit_notes where invoice_id=$1`,
      [request.invoice_id],
    );
    await client.query(
      `update commercial_invoices
          set credited_minor=$2,
              status=case when $2::bigint + amount_paid_minor >= total_minor then 'credited' else status end,
              updated_at=now()
        where id=$1 and organization_id=$3`,
      [request.invoice_id, creditTotal.rows[0].total, req.user!.organizationId],
    );
    await client.query(
      `insert into commercial_audit_events(organization_id,actor_user_id,action,resource_type,resource_id,after_state,ip_address)
       values($1,$2,'credit_note.issued','credit_note',$3,$4::jsonb,$5::inet)`,
      [req.user!.organizationId, req.user!.id, note.rows[0].id, JSON.stringify({ creditNoteNumber: noteNumber, amountMinor: String(request.amount_minor), currency: request.currency }), req.ip ?? null],
    );
    await client.query("commit");
    sendSuccess(res, note.rows[0], "Credit note issued; original invoice remains unchanged");
  } catch (e) {
    await client.query("rollback").catch(() => undefined);
    next(e);
  } finally {
    client.release();
  }
});

router.use("/organization", org);
export default router;
