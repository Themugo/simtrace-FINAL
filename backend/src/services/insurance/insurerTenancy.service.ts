import crypto from "node:crypto";
import type { PoolClient } from "pg";
import { getPostgresPool } from "../../db/postgres.js";
import { User } from "../../../db/index.js";
import { evaluatePersistedAccount } from "../../security/authenticationFacts.js";

export const INSURANCE_CAPABILITIES = {
  insurer_admin: [
    "insurance.organization.manage","insurance.members.invite","insurance.members.revoke","insurance.members.assign_role",
    "insurance.policy.read","insurance.policy.verify","insurance.claim.read","insurance.claim.assign",
    "insurance.claim.assess","insurance.claim.approve","insurance.claim.reject","insurance.claim.settle",
    "insurance.evidence.read","insurance.evidence.upload","insurance.audit.read","insurance.integration.manage",
  ],
  operations_manager: [
    "insurance.members.invite","insurance.policy.read","insurance.claim.read","insurance.claim.assign",
    "insurance.claim.assess","insurance.evidence.read","insurance.audit.read",
  ],
  claims_assessor: ["insurance.policy.read","insurance.claim.read","insurance.claim.assess","insurance.evidence.read"],
  senior_claims_approver: ["insurance.policy.read","insurance.claim.read","insurance.claim.approve","insurance.claim.reject","insurance.evidence.read"],
  policy_verification_officer: ["insurance.policy.read","insurance.policy.verify"],
  fraud_risk_analyst: ["insurance.policy.read","insurance.claim.read","insurance.evidence.read"],
  compliance_officer: ["insurance.policy.read","insurance.claim.read","insurance.evidence.read","insurance.audit.read"],
  read_only_auditor: ["insurance.policy.read","insurance.claim.read","insurance.evidence.read","insurance.audit.read"],
} as const;

export type InsurerRole = keyof typeof INSURANCE_CAPABILITIES;
export type InsurerCapability = typeof INSURANCE_CAPABILITIES[InsurerRole][number];

export interface InsurerIdentityProfile {
  externalIdentityId: string;
  email?: string;
  phone?: string;
  displayName?: string;
  emailVerified?: boolean;
  phoneVerified?: boolean;
}

export interface InsurerContext {
  insurerOrganizationId: string;
  platformOrganizationId: string;
  userId: string;
  externalIdentityId: string;
  email?: string;
  legalName: string;
  verificationStatus: string;
  operationalStatus: string;
  integrationOnboardingStatus: string;
  membershipId: string;
  roleKey: InsurerRole;
  capabilities: string[];
}

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

export async function syncInsurerIdentity(profile:InsurerIdentityProfile):Promise<string> {
  const externalId=profile.externalIdentityId.trim();
  if(!/^(?:[a-f0-9]{24}|[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12})$/i.test(externalId)) {
    throw new Error("INVALID_EXTERNAL_IDENTITY");
  }
  const verifiedEmail=profile.emailVerified && profile.email ? profile.email.trim().toLowerCase() : null;
  const verifiedPhone=profile.phoneVerified && profile.phone ? profile.phone.trim() : null;
  const displayName=profile.displayName?.trim().slice(0,160) || null;
  const client=await getPostgresPool().connect();
  try {
    await client.query("begin");
    const linked=await client.query(
      "select id,status from users where external_identity_id=$1 for update",[externalId],
    );
    if(linked.rows[0]) {
      if(linked.rows[0].status!=="active") throw new Error("IDENTITY_ACCOUNT_DISABLED");
      const updated=await client.query(
        `update users set
          email=case when $2::text is not null then $2 else email end,
          phone=case when $3::text is not null then $3 else phone end,
          email_verified=email_verified or $4,
          phone_verified=phone_verified or $5,
          display_name=coalesce($6,display_name),updated_at=now()
         where id=$1 returning id`,
        [linked.rows[0].id,verifiedEmail,verifiedPhone,Boolean(verifiedEmail),Boolean(verifiedPhone),displayName],
      );
      await client.query("commit");
      return updated.rows[0].id;
    }

    if(!verifiedEmail && !verifiedPhone) throw new Error("VERIFIED_CONTACT_REQUIRED");
    const candidates:any[]=[];
    if(verifiedEmail) {
      const match=await client.query("select id,external_identity_id,status from users where email=$1 for update",[verifiedEmail]);
      if(match.rows[0]) candidates.push(match.rows[0]);
    }
    if(verifiedPhone) {
      const match=await client.query("select id,external_identity_id,status from users where phone=$1 for update",[verifiedPhone]);
      if(match.rows[0] && !candidates.some((candidate)=>candidate.id===match.rows[0].id)) candidates.push(match.rows[0]);
    }
    if(candidates.length>1) throw new Error("IDENTITY_BINDING_CONFLICT");
    const candidate=candidates[0];
    if(candidate && candidate.external_identity_id && candidate.external_identity_id!==externalId) {
      throw new Error("IDENTITY_BINDING_CONFLICT");
    }
    if(candidate) {
      if(candidate.status!=="active") throw new Error("IDENTITY_ACCOUNT_DISABLED");
      const bound=await client.query(
        `update users set external_identity_id=$2,
          email_verified=email_verified or $3,phone_verified=phone_verified or $4,
          display_name=coalesce($5,display_name),updated_at=now()
         where id=$1 and (external_identity_id is null or external_identity_id=$2)
         returning id`,
        [candidate.id,externalId,Boolean(verifiedEmail),Boolean(verifiedPhone),displayName],
      );
      if(!bound.rows[0]) throw new Error("IDENTITY_BINDING_CONFLICT");
      await client.query("commit");
      return bound.rows[0].id;
    }
    const created=await client.query(
      `insert into users(id,external_identity_id,email,phone,display_name,email_verified,phone_verified,status)
       values(gen_random_uuid(),$1,$2,$3,$4,$5,$6,'active') returning id`,
      [externalId,verifiedEmail,verifiedPhone,displayName,Boolean(verifiedEmail),Boolean(verifiedPhone)],
    );
    await client.query("commit");
    return created.rows[0].id;
  } catch(error) {
    await client.query("rollback");
    throw error;
  } finally { client.release(); }
}

export async function listInsurerInvitations(profile:InsurerIdentityProfile) {
  const userId=await syncInsurerIdentity(profile);
  const result=await getPostgresPool().query(
    `select io.id as insurer_organization_id,io.legal_name,io.trading_name,
      im.id as membership_id,im.role_key,im.invited_at,im.expires_at
     from insurer_memberships im
     join insurer_organizations io on io.id=im.insurer_organization_id
     where im.user_id=$1 and im.status='invited'
       and (im.expires_at is null or im.expires_at>now())
     order by im.invited_at desc`,
    [userId],
  );
  return result.rows;
}

export async function listInsurerOrganizations(profile:InsurerIdentityProfile) {
  const userId=await syncInsurerIdentity(profile);
  const result=await getPostgresPool().query(
    `select io.id as insurer_organization_id,io.legal_name,io.trading_name,
      io.verification_status,io.operational_status,im.role_key,im.status as membership_status
     from insurer_memberships im
     join insurer_organizations io on io.id=im.insurer_organization_id
     where im.user_id=$1 and im.status='active'
       and (im.expires_at is null or im.expires_at>now())
     order by io.legal_name`,
    [userId],
  );
  return result.rows;
}

export async function resolveInsurerContext(
  insurerOrganizationId:string, profile:InsurerIdentityProfile, allowInvitation=false,
):Promise<InsurerContext|null> {
  if(!UUID.test(insurerOrganizationId)) return null;
  const userId=await syncInsurerIdentity(profile);
  const pool=getPostgresPool();
  const result=await pool.query(
    `select io.id as insurer_organization_id,io.platform_organization_id,io.legal_name,
      io.verification_status,io.operational_status,io.integration_onboarding_status,
      im.id as membership_id,im.role_key,im.capabilities
     from insurer_organizations io
     join organizations o on o.id=io.platform_organization_id and o.type::text='insurance'
     join insurer_memberships im on im.insurer_organization_id=io.id and im.user_id=$2
     where io.id=$1 and im.status=any($3::text[])
       and (im.expires_at is null or im.expires_at>now())
       and o.status::text='active'
     limit 1`,
    [insurerOrganizationId,userId,allowInvitation?["active","invited"]:["active"]],
  );
  if(!result.rows[0]) return null;
  const row=result.rows[0];
  const roleKey=row.role_key as InsurerRole;
  const safeRoleCaps=(INSURANCE_CAPABILITIES as Record<string,readonly string[]>)[roleKey]??[];
  const storedCaps=Array.isArray(row.capabilities)?row.capabilities.filter((v:unknown)=>typeof v==="string"):[];
  const capabilities=storedCaps.filter((cap:string)=>safeRoleCaps.includes(cap));
  return {
    insurerOrganizationId:row.insurer_organization_id,
    platformOrganizationId:row.platform_organization_id,
    userId,
    externalIdentityId:profile.externalIdentityId,
    email:profile.emailVerified ? profile.email : undefined,
    legalName:row.legal_name,
    verificationStatus:row.verification_status,
    operationalStatus:row.operational_status,
    integrationOnboardingStatus:row.integration_onboarding_status,
    membershipId:row.membership_id,
    roleKey,
    capabilities,
  };
}

export function hasInsurerCapability(context: InsurerContext, capability: string): boolean {
  return context.capabilities.includes(capability);
}

function canonicalJson(value: unknown): string {
  if (value === undefined) return "null";
  if (value === null || typeof value !== "object") return JSON.stringify(value) ?? "null";
  if (value instanceof Date) return JSON.stringify(value.toISOString());
  if (Array.isArray(value)) return `[${value.map((item) => canonicalJson(item)).join(",")}]`;
  const record = value as Record<string, unknown>;
  return `{${Object.keys(record).sort().map((key) => `${JSON.stringify(key)}:${canonicalJson(record[key])}`).join(",")}}`;
}

async function appendAudit(client: PoolClient, input: {
  insurerOrganizationId: string; actorUserId: string; action: string; resourceType: string;
  resourceId?: string; outcome: "success"|"denied"|"blocked"|"failure";
  requestId?: string; ipAddress?: string; metadata?: Record<string, unknown>;
}): Promise<void> {
  // Serialize the per-tenant hash chain so concurrent events cannot fork it.
  await client.query("select pg_advisory_xact_lock(hashtext($1))",[input.insurerOrganizationId]);
  const last = await client.query(
    "select event_hash from insurer_audit_events where insurer_organization_id=$1 order by sequence_no desc limit 1",
    [input.insurerOrganizationId],
  );
  const previousHash = last.rows[0]?.event_hash ?? null;
  const occurredAt = new Date().toISOString();
  const body = canonicalJson({
    insurerOrganizationId: input.insurerOrganizationId, actorUserId: input.actorUserId,
    action: input.action, resourceType: input.resourceType, resourceId: input.resourceId ?? null,
    outcome: input.outcome, requestId: input.requestId ?? null,
    ipAddress: input.ipAddress ?? null, occurredAt, metadata: input.metadata ?? {},
  });
  const eventHash = crypto.createHash("sha256").update(`${previousHash ?? ""}\n${body}`).digest("hex");
  await client.query(
    `insert into insurer_audit_events
      (insurer_organization_id,actor_user_id,action,resource_type,resource_id,outcome,request_id,ip_address,metadata,previous_hash,event_hash,occurred_at)
     values ($1,$2,$3,$4,$5,$6,$7,$8,$9::jsonb,$10,$11,$12)`,
    [input.insurerOrganizationId,input.actorUserId,input.action,input.resourceType,input.resourceId ?? null,
      input.outcome,input.requestId ?? null,input.ipAddress ?? null,JSON.stringify(input.metadata ?? {}),previousHash,eventHash,occurredAt],
  );
}

export async function acceptInsurerInvitation(context: InsurerContext, requestId?: string, ipAddress?: string) {
  const client=await getPostgresPool().connect();
  try {
    await client.query("begin");
    const result=await client.query(
      `update insurer_memberships set status='active',activated_at=now(),updated_at=now()
       where insurer_organization_id=$1 and user_id=$2 and status='invited'
         and (expires_at is null or expires_at>now())
       returning id,user_id,role_key,status,activated_at`,
      [context.insurerOrganizationId,context.userId],
    );
    if(!result.rows[0]) throw new Error("INVITATION_NOT_FOUND_OR_EXPIRED");
    await appendAudit(client,{
      insurerOrganizationId:context.insurerOrganizationId,actorUserId:context.userId,
      action:"insurer.member.invitation_accepted",resourceType:"insurer_membership",
      resourceId:result.rows[0].id,outcome:"success",requestId,ipAddress,
    });
    await client.query("commit");
    return result.rows[0];
  } catch(error) { await client.query("rollback"); throw error; }
  finally { client.release(); }
}

export async function listInsurerIntegrations(context: InsurerContext) {
  if(!hasInsurerCapability(context,"insurance.integration.manage") &&
     !hasInsurerCapability(context,"insurance.organization.manage")) throw new Error("CAPABILITY_REQUIRED");
  const result=await getPostgresPool().query(
    `select id,provider_key,provider_display_name,onboarding_status,
      partner_approval_reference is not null as has_partner_approval,
      credential_secret_reference is not null as has_credential_reference,
      sandbox_evidence_reference is not null as has_sandbox_evidence,
      certification_reference is not null as has_certification,
      activated_at,created_at,updated_at
     from insurer_integration_registry where insurer_organization_id=$1 order by created_at`,
    [context.insurerOrganizationId],
  );
  return result.rows;
}

export async function registerProspectiveIntegration(input:{
  context:InsurerContext; actorUserId:string; providerKey:string; displayName:string;
  requestId?:string; ipAddress?:string;
}) {
  if(!hasInsurerCapability(input.context,"insurance.integration.manage")) {
    await recordDeniedAudit(input.context,input.actorUserId,"insurer.integration.registration_denied","capability_missing",input.requestId,input.ipAddress);
    throw new Error("CAPABILITY_REQUIRED");
  }
  const providerKey=input.providerKey.trim().toLowerCase();
  const displayName=input.displayName.trim();
  if(!/^[a-z0-9][a-z0-9._-]{1,63}$/.test(providerKey) || !displayName || displayName.length>120)
    throw new Error("INVALID_INTEGRATION_INPUT");
  const client=await getPostgresPool().connect();
  try {
    await client.query("begin");
    const result=await client.query(
      `insert into insurer_integration_registry
       (insurer_organization_id,provider_key,provider_display_name,onboarding_status)
       values ($1,$2,$3,'not_onboarded')
       on conflict(insurer_organization_id,provider_key) do nothing
       returning id,provider_key,provider_display_name,onboarding_status,created_at`,
      [input.context.insurerOrganizationId,providerKey,displayName],
    );
    if(!result.rows[0]) throw new Error("INTEGRATION_ALREADY_REGISTERED");
    await appendAudit(client,{
      insurerOrganizationId:input.context.insurerOrganizationId,actorUserId:input.actorUserId,
      action:"insurer.integration.prospect_registered",resourceType:"insurer_integration",
      resourceId:result.rows[0].id,outcome:"success",requestId:input.requestId,ipAddress:input.ipAddress,
      metadata:{providerKey},
    });
    await client.query("commit");
    return result.rows[0];
  } catch(error) { await client.query("rollback"); throw error; }
  finally { client.release(); }
}

export function assertMakerCheckerSeparation(assessorUserId:string, checkerUserId:string):void {
  if(!assessorUserId || !checkerUserId || assessorUserId===checkerUserId) {
    throw new Error("MAKER_CHECKER_SEPARATION_VIOLATION");
  }
}

async function recordDeniedAudit(
  context:InsurerContext,actorUserId:string,action:string,reason:string,requestId?:string,ipAddress?:string,
) {
  const client=await getPostgresPool().connect();
  try {
    await client.query("begin");
    await appendAudit(client,{
      insurerOrganizationId:context.insurerOrganizationId,actorUserId,action,
      resourceType:"authorization",outcome:"denied",requestId,ipAddress,metadata:{reason},
    });
    await client.query("commit");
  } catch(error) { await client.query("rollback"); throw error; }
  finally { client.release(); }
}

export async function listInsurerMembers(context: InsurerContext) {
  const result = await getPostgresPool().query(
    `select im.id,im.user_id,im.role_key,im.status,im.invited_at,im.activated_at,im.expires_at,
      u.email,u.display_name
     from insurer_memberships im join users u on u.id=im.user_id
     where im.insurer_organization_id=$1 order by im.created_at`,
    [context.insurerOrganizationId],
  );
  return result.rows;
}

export async function inviteInsurerMember(input: {
  context: InsurerContext; actorUserId: string; targetEmail: string; roleKey: InsurerRole;
  requestId?: string; ipAddress?: string;
}) {
  const targetEmail=input.targetEmail.trim().toLowerCase();
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(targetEmail) || targetEmail.length>254 || !Object.hasOwn(INSURANCE_CAPABILITIES,input.roleKey)) {
    throw new Error("INVALID_MEMBERSHIP_INPUT");
  }
  if (input.roleKey === "insurer_admin") {
    await recordDeniedAudit(input.context,input.actorUserId,"insurer.member.invite_denied","administrator_role_requires_governed_bootstrap",input.requestId,input.ipAddress);
    throw new Error("ADMIN_ROLE_ASSIGNMENT_REQUIRES_GOVERNED_BOOTSTRAP");
  }
  if (targetEmail === input.context.email?.toLowerCase()) {
    await recordDeniedAudit(input.context,input.actorUserId,"insurer.member.invite_denied","self_role_assignment",input.requestId,input.ipAddress);
    throw new Error("SELF_ROLE_ASSIGNMENT_DENIED");
  }
  if (!hasInsurerCapability(input.context,"insurance.members.invite")) {
    await recordDeniedAudit(input.context,input.actorUserId,"insurer.member.invite_denied","capability_missing",input.requestId,input.ipAddress);
    throw new Error("CAPABILITY_REQUIRED");
  }
  const targetCapabilities = [...INSURANCE_CAPABILITIES[input.roleKey]];
  if (!hasInsurerCapability(input.context,"insurance.members.assign_role") &&
      targetCapabilities.some((capability) => !hasInsurerCapability(input.context,capability))) {
    await recordDeniedAudit(input.context,input.actorUserId,"insurer.member.invite_denied","role_capability_escalation",input.requestId,input.ipAddress);
    throw new Error("ROLE_ASSIGNMENT_NOT_AUTHORIZED");
  }
  // Resolve the invitee from the authoritative SIMTRACE account store first.
  // Never rely on a pre-existing PostgreSQL shadow row or caller-supplied user ID.
  const mongoUser = await User.findOne({ email: targetEmail, emailVerified: true }).lean();
  if (!mongoUser || !evaluatePersistedAccount(mongoUser,mongoUser.tokenVersion).allowed) {
    throw new Error("TARGET_USER_NOT_ACTIVE");
  }
  const targetUserId = await syncInsurerIdentity({
    externalIdentityId: String(mongoUser._id),
    email: mongoUser.email,
    phone: mongoUser.phone,
    displayName: mongoUser.name,
    emailVerified: mongoUser.emailVerified === true,
    phoneVerified: mongoUser.phoneVerified === true,
  });

  const client = await getPostgresPool().connect();
  try {
    await client.query("begin");
    const user = await client.query("select id from users where id=$1 and status='active'",[targetUserId]);
    if (!user.rows[0]) throw new Error("TARGET_USER_NOT_ACTIVE");
    const result = await client.query(
      `insert into insurer_memberships
       (insurer_organization_id,user_id,role_key,capabilities,status,invited_by,invited_at,expires_at)
       values ($1,$2,$3,$4::jsonb,'invited',$5,now(),now()+interval '7 days')
       on conflict(insurer_organization_id,user_id) do update set
         role_key=excluded.role_key,capabilities=excluded.capabilities,status='invited',
         invited_by=excluded.invited_by,invited_at=now(),activated_at=null,revoked_at=null,
         expires_at=now()+interval '7 days',updated_at=now()
       where insurer_memberships.status in ('invited','suspended','revoked','expired')
       returning id,user_id,role_key,status,invited_at,expires_at`,
      [input.context.insurerOrganizationId,user.rows[0].id,input.roleKey,JSON.stringify(targetCapabilities),input.actorUserId],
    );
    if(!result.rows[0]) throw new Error("MEMBERSHIP_ALREADY_ACTIVE");
    await appendAudit(client,{
      insurerOrganizationId:input.context.insurerOrganizationId,actorUserId:input.actorUserId,
      action:"insurer.member.invited",resourceType:"insurer_membership",resourceId:result.rows[0].id,
      outcome:"success",requestId:input.requestId,ipAddress:input.ipAddress,
      metadata:{assignedRole:input.roleKey},
    });
    await client.query("commit");
    return result.rows[0];
  } catch (error) {
    await client.query("rollback");
    throw error;
  } finally { client.release(); }
}

export async function changeInsurerMemberStatus(input: {
  context: InsurerContext; actorUserId: string; membershipId: string; status: "suspended"|"revoked";
  requestId?: string; ipAddress?: string;
}) {
  if (!UUID.test(input.membershipId)) throw new Error("INVALID_MEMBERSHIP_ID");
  if (input.membershipId === input.context.membershipId) {
    await recordDeniedAudit(input.context,input.actorUserId,"insurer.member.status_change_denied","self_membership_change",input.requestId,input.ipAddress);
    throw new Error("SELF_MEMBERSHIP_CHANGE_DENIED");
  }
  const capability = input.status === "revoked" ? "insurance.members.revoke" : "insurance.organization.manage";
  if (!hasInsurerCapability(input.context,capability)) {
    await recordDeniedAudit(input.context,input.actorUserId,"insurer.member.status_change_denied","capability_missing",input.requestId,input.ipAddress);
    throw new Error("CAPABILITY_REQUIRED");
  }
  const client = await getPostgresPool().connect();
  try {
    await client.query("begin");
    // Serialize governance changes for this insurer and prevent removal of its
    // final active administrator.
    await client.query("select id from insurer_organizations where id=$1 for update",[input.context.insurerOrganizationId]);
    const target = await client.query(
      "select role_key,status from insurer_memberships where insurer_organization_id=$1 and id=$2 for update",
      [input.context.insurerOrganizationId,input.membershipId],
    );
    if (!target.rows[0]) throw new Error("MEMBERSHIP_NOT_FOUND");
    if (target.rows[0].role_key === "insurer_admin" && target.rows[0].status === "active") {
      const admins = await client.query(
        "select count(*)::int as count from insurer_memberships where insurer_organization_id=$1 and role_key='insurer_admin' and status='active'",
        [input.context.insurerOrganizationId],
      );
      if (admins.rows[0].count <= 1) {
        await appendAudit(client,{
          insurerOrganizationId:input.context.insurerOrganizationId,actorUserId:input.actorUserId,
          action:"insurer.member.last_admin_change_denied",resourceType:"insurer_membership",
          resourceId:input.membershipId,outcome:"denied",requestId:input.requestId,ipAddress:input.ipAddress,
          metadata:{reason:"last_active_administrator"},
        });
        await client.query("commit");
        throw new Error("LAST_INSURER_ADMIN_REQUIRED");
      }
    }
    const result = await client.query(
      `update insurer_memberships set status=$3,
       revoked_at=case when $3='revoked' then now() else null end,updated_at=now()
       where insurer_organization_id=$1 and id=$2 and (
         ($3='suspended' and status='active') or
         ($3='revoked' and status in ('active','invited','suspended'))
       )
       returning id,user_id,role_key,status,activated_at,revoked_at`,
      [input.context.insurerOrganizationId,input.membershipId,input.status],
    );
    if (!result.rows[0]) throw new Error("MEMBERSHIP_NOT_FOUND");
    await appendAudit(client,{
      insurerOrganizationId:input.context.insurerOrganizationId,actorUserId:input.actorUserId,
      action:`insurer.member.${input.status}`,resourceType:"insurer_membership",resourceId:input.membershipId,
      outcome:"success",requestId:input.requestId,ipAddress:input.ipAddress,
    });
    await client.query("commit");
    return result.rows[0];
  } catch(error) {
    await client.query("rollback");
    throw error;
  } finally { client.release(); }
}

export async function registerPolicyForVerification(input: {
  context: InsurerContext; actorUserId: string; externalPolicyReference: string;
  coverageStart?: string; coverageEnd?: string; coveredDeviceReference?: string;
  requestId?: string; ipAddress?: string;
}) {
  if (!hasInsurerCapability(input.context,"insurance.policy.verify")) {
    await recordDeniedAudit(input.context,input.actorUserId,"insurer.policy.verification_denied","capability_missing",input.requestId,input.ipAddress);
    throw new Error("CAPABILITY_REQUIRED");
  }
  const reference = input.externalPolicyReference.trim();
  if (!reference || reference.length > 160) throw new Error("INVALID_POLICY_REFERENCE");
  const start = input.coverageStart ? Date.parse(input.coverageStart) : undefined;
  const end = input.coverageEnd ? Date.parse(input.coverageEnd) : undefined;
  if ((input.coverageStart && !Number.isFinite(start)) || (input.coverageEnd && !Number.isFinite(end)) ||
      (start !== undefined && end !== undefined && end <= start) ||
      (input.coveredDeviceReference && input.coveredDeviceReference.length > 160)) {
    throw new Error("INVALID_POLICY_COVERAGE_DETAILS");
  }
  const client = await getPostgresPool().connect();
  try {
    await client.query("begin");
    const result = await client.query(
      `insert into insurer_policy_verifications
       (insurer_organization_id,external_policy_reference,verification_status,verification_method,
        coverage_start,coverage_end,covered_device_reference,created_by)
       values ($1,$2,'pending_verification','manual_review_pending',$3,$4,$5,$6)
       on conflict(insurer_organization_id,external_policy_reference) do update set
        coverage_start=excluded.coverage_start,coverage_end=excluded.coverage_end,
        covered_device_reference=excluded.covered_device_reference,updated_at=now()
       where insurer_policy_verifications.verification_status='pending_verification'
       returning id,external_policy_reference,verification_status,verification_method,
        coverage_start,coverage_end,covered_device_reference,created_at`,
      [input.context.insurerOrganizationId,reference,input.coverageStart??null,input.coverageEnd??null,
       input.coveredDeviceReference??null,input.actorUserId],
    );
    if(!result.rows[0]) throw new Error("POLICY_VERIFICATION_RECORD_LOCKED");
    await appendAudit(client,{
      insurerOrganizationId:input.context.insurerOrganizationId,actorUserId:input.actorUserId,
      action:"insurer.policy.verification_requested",resourceType:"insurer_policy_verification",
      resourceId:result.rows[0].id,outcome:"success",requestId:input.requestId,ipAddress:input.ipAddress,
    });
    await client.query("commit");
    return result.rows[0];
  } catch(error) { await client.query("rollback"); throw error; }
  finally { client.release(); }
}

export async function listPolicyVerificationRequests(context:InsurerContext) {
  if(!hasInsurerCapability(context,"insurance.policy.read")) throw new Error("CAPABILITY_REQUIRED");
  const result=await getPostgresPool().query(
    `select id,external_policy_reference,verification_status,verification_method,
      coverage_start,coverage_end,covered_device_reference,created_at,updated_at
     from insurer_policy_verifications where insurer_organization_id=$1 order by created_at desc limit 200`,
    [context.insurerOrganizationId],
  );
  return result.rows;
}

export async function verifyInsurerAuditChain(context: InsurerContext) {
  if (!hasInsurerCapability(context,"insurance.audit.read")) throw new Error("CAPABILITY_REQUIRED");
  const pool = getPostgresPool();
  let afterSequence = "0";
  let eventCount = 0;
  let previousHash: string | null = null;
  const pageSize = 1000;

  while (true) {
    const result = await pool.query(
      `select sequence_no,actor_user_id,action,resource_type,resource_id,outcome,request_id,
        ip_address,metadata,previous_hash,event_hash,occurred_at
       from insurer_audit_events
       where insurer_organization_id=$1 and sequence_no>$2
       order by sequence_no asc limit $3`,
      [context.insurerOrganizationId,afterSequence,pageSize],
    );
    for (const row of result.rows) {
      eventCount += 1;
      afterSequence = String(row.sequence_no);
      if ((row.previous_hash ?? null) !== previousHash) {
        return { valid:false, eventCount, brokenAtSequence:afterSequence, reason:"PREVIOUS_HASH_MISMATCH" };
      }
      const occurredAt = new Date(row.occurred_at).toISOString();
      const body = canonicalJson({
        insurerOrganizationId:context.insurerOrganizationId,
        actorUserId:row.actor_user_id,
        action:row.action,
        resourceType:row.resource_type,
        resourceId:row.resource_id ?? null,
        outcome:row.outcome,
        requestId:row.request_id ?? null,
        ipAddress:row.ip_address ?? null,
        occurredAt,
        metadata:row.metadata ?? {},
      });
      const expectedHash = crypto.createHash("sha256").update(`${previousHash ?? ""}\n${body}`).digest("hex");
      if (expectedHash !== row.event_hash) {
        return { valid:false, eventCount, brokenAtSequence:afterSequence, reason:"EVENT_HASH_MISMATCH" };
      }
      previousHash = row.event_hash;
    }
    if (result.rows.length < pageSize) break;
  }
  return { valid:true, eventCount, lastEventHash:previousHash };
}

export async function listInsurerAudit(context: InsurerContext, limit=100) {
  const safeLimit = Math.min(Math.max(Math.floor(limit)||100,1),250);
  const result = await getPostgresPool().query(
    `select sequence_no,actor_user_id,action,resource_type,resource_id,outcome,request_id,metadata,event_hash,previous_hash,occurred_at
     from insurer_audit_events where insurer_organization_id=$1 order by sequence_no desc limit $2`,
    [context.insurerOrganizationId,safeLimit],
  );
  return result.rows;
}

export async function getInsurerFoundationStatus(context: InsurerContext) {
  const result = await getPostgresPool().query(
    `select
      (select count(*)::int from insurer_memberships where insurer_organization_id=$1 and status='active') as active_members,
      (select count(*)::int from insurer_policy_verifications where insurer_organization_id=$1 and verification_status='verified') as verified_policies,
      (select count(*)::int from insurer_policy_verifications where insurer_organization_id=$1 and verification_status='pending_verification') as pending_policy_verifications,
      (select count(*)::int from insurer_evidence_objects where insurer_organization_id=$1) as evidence_objects,
      (select count(*)::int from insurer_integration_registry where insurer_organization_id=$1) as registered_integrations`,
    [context.insurerOrganizationId],
  );
  return {
    insurerOrganizationId:context.insurerOrganizationId, legalName:context.legalName,
    verificationStatus:context.verificationStatus, operationalStatus:context.operationalStatus,
    integrationOnboardingStatus:context.integrationOnboardingStatus,
    metrics:result.rows[0],
    claimsProcessingEnabled:false,
    settlementEnabled:false,
    releaseGate:"BLOCKED",
    blocker:"INSURER_SECURITY_FOUNDATION_NOT_CERTIFIED",
  };
}
