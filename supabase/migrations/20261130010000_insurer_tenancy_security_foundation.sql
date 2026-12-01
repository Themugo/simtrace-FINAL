-- SIMTRACE Insurance: insurer tenancy and security foundation.
-- Operational claims processing and settlement remain deliberately disabled.
-- Bind the existing Mongo-backed authenticated identity to the canonical PostgreSQL user.
-- Only verified contact points may be used to attach an existing user record.
alter table users add column if not exists external_identity_id text;
alter table users add column if not exists email_verified boolean not null default false;
alter table users add column if not exists phone_verified boolean not null default false;
create unique index if not exists users_external_identity_id_uq
  on users(external_identity_id) where external_identity_id is not null;

create table if not exists insurer_organizations (
  id uuid primary key default gen_random_uuid(),
  platform_organization_id uuid not null unique references organizations(id) on delete restrict,
  legal_name text not null,
  trading_name text,
  registration_number text,
  verification_status text not null default 'pending'
    check (verification_status in ('pending','verified','rejected','suspended')),
  operational_status text not null default 'pending'
    check (operational_status in ('pending','active','suspended','closed')),
  integration_onboarding_status text not null default 'not_onboarded'
    check (integration_onboarding_status in ('not_onboarded','onboarding_in_progress','awaiting_partner_approval','credentials_pending','sandbox_pending','sandbox_testing','certification_pending','approved_for_controlled_activation','active','suspended','revoked')),
  contact jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  check (operational_status <> 'active' or verification_status='verified')
);

create table if not exists insurer_memberships (
  id uuid primary key default gen_random_uuid(),
  insurer_organization_id uuid not null references insurer_organizations(id) on delete cascade,
  user_id uuid not null references users(id) on delete restrict,
  role_key text not null check (role_key in (
    'insurer_admin','operations_manager','claims_assessor','senior_claims_approver',
    'policy_verification_officer','fraud_risk_analyst','compliance_officer','read_only_auditor'
  )),
  capabilities jsonb not null default '[]'::jsonb,
  status text not null default 'invited' check (status in ('invited','active','suspended','revoked','expired')),
  invited_by uuid references users(id) on delete set null,
  invited_at timestamptz not null default now(),
  activated_at timestamptz,
  expires_at timestamptz,
  revoked_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique(insurer_organization_id,user_id),
  check (expires_at is null or expires_at>invited_at)
);
create index if not exists idx_insurer_memberships_user_status
  on insurer_memberships(user_id,status,insurer_organization_id);

create table if not exists insurer_audit_events (
  id uuid primary key default gen_random_uuid(),
  insurer_organization_id uuid not null references insurer_organizations(id) on delete restrict,
  sequence_no bigserial,
  actor_user_id uuid references users(id) on delete set null,
  action text not null,
  resource_type text not null,
  resource_id text,
  outcome text not null check (outcome in ('success','denied','blocked','failure')),
  request_id text,
  ip_address text,
  metadata jsonb not null default '{}'::jsonb,
  previous_hash text,
  event_hash text not null,
  occurred_at timestamptz not null default now(),
  unique(insurer_organization_id,sequence_no),
  check (event_hash ~ '^[0-9a-f]{64}$'),
  check (previous_hash is null or previous_hash ~ '^[0-9a-f]{64}$')
);
create index if not exists idx_insurer_audit_tenant_time
  on insurer_audit_events(insurer_organization_id,occurred_at desc);

create table if not exists insurer_policy_verifications (
  id uuid primary key default gen_random_uuid(),
  insurer_organization_id uuid not null references insurer_organizations(id) on delete restrict,
  external_policy_reference text not null,
  verification_status text not null default 'pending_verification'
    check (verification_status in ('pending_verification','verified','rejected','expired','suspended')),
  verification_method text not null default 'manual_review_pending',
  coverage_start timestamptz,
  coverage_end timestamptz,
  covered_device_reference text,
  evidence_source_reference text,
  verified_by uuid references users(id) on delete set null,
  verified_at timestamptz,
  created_by uuid references users(id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique(insurer_organization_id,external_policy_reference),
  check (verification_status <> 'verified' or (verified_by is not null and verified_at is not null)),
  check (coverage_end is null or coverage_start is null or coverage_end>coverage_start)
);
create index if not exists idx_insurer_policy_verification_status
  on insurer_policy_verifications(insurer_organization_id,verification_status);

create table if not exists insurer_evidence_objects (
  id uuid primary key default gen_random_uuid(),
  insurer_organization_id uuid not null references insurer_organizations(id) on delete restrict,
  owner_user_id uuid references users(id) on delete set null,
  storage_key text not null unique,
  original_filename text,
  detected_mime_type text,
  byte_size bigint check (byte_size is null or byte_size >= 0),
  sha256 text,
  scan_status text not null default 'pending'
    check (scan_status in ('pending','clean','quarantined','rejected','unavailable')),
  access_status text not null default 'disabled'
    check (access_status in ('disabled','available','revoked','deleted')),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  check (access_status <> 'available' or scan_status='clean')
);
create index if not exists idx_insurer_evidence_tenant
  on insurer_evidence_objects(insurer_organization_id,created_at desc);

-- Review metadata is a future maker-checker control plane only; operational claim
-- decisions remain disabled by the API release gate.
create table if not exists insurer_claim_review_controls (
  id uuid primary key default gen_random_uuid(),
  insurer_organization_id uuid not null references insurer_organizations(id) on delete restrict,
  external_claim_reference text not null,
  assessor_user_id uuid not null references users(id) on delete restrict,
  recommendation text not null check (recommendation in ('approve','reject','refer')),
  review_status text not null default 'pending_independent_review'
    check (review_status in ('pending_independent_review','reviewed','withdrawn')),
  checker_user_id uuid references users(id) on delete restrict,
  checker_decision text check (checker_decision in ('approve','reject','refer')),
  assessed_at timestamptz not null default now(),
  checked_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique(insurer_organization_id,external_claim_reference),
  check (checker_user_id is null or checker_user_id <> assessor_user_id),
  check ((checker_user_id is null and checked_at is null and checker_decision is null)
      or (checker_user_id is not null and checked_at is not null and checker_decision is not null)),
  check (review_status <> 'reviewed' or checker_user_id is not null),
  check (review_status <> 'pending_independent_review' or checker_user_id is null),
  check (checked_at is null or checked_at>=assessed_at)
);

create table if not exists insurer_integration_registry (
  id uuid primary key default gen_random_uuid(),
  insurer_organization_id uuid not null references insurer_organizations(id) on delete restrict,
  provider_key text not null,
  provider_display_name text not null,
  onboarding_status text not null default 'not_onboarded'
    check (onboarding_status in ('not_onboarded','onboarding_in_progress','awaiting_partner_approval','credentials_pending','sandbox_pending','sandbox_testing','certification_pending','approved_for_controlled_activation','active','suspended','revoked')),
  partner_approval_reference text,
  credential_secret_reference text,
  sandbox_evidence_reference text,
  certification_reference text,
  activated_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique(insurer_organization_id,provider_key),
  check (onboarding_status <> 'active' or (
    partner_approval_reference is not null and credential_secret_reference is not null
    and sandbox_evidence_reference is not null and certification_reference is not null
    and activated_at is not null
  ))
);

-- RLS is an additional database boundary. Application queries still enforce tenant membership.
do $$ declare t text; begin
  foreach t in array array[
    'insurer_organizations','insurer_memberships','insurer_audit_events',
    'insurer_policy_verifications','insurer_evidence_objects','insurer_integration_registry','insurer_claim_review_controls'
  ] loop
    execute format('alter table %I enable row level security',t);
  end loop;
end $$;

drop policy if exists insurer_organizations_tenant_select on insurer_organizations;
create policy insurer_organizations_tenant_select on insurer_organizations
  for select using (platform_organization_id =
    nullif(nullif(current_setting('request.jwt.claims',true),'')::jsonb->>'organization_id','')::uuid);
drop policy if exists insurer_memberships_tenant_access on insurer_memberships;
create policy insurer_memberships_tenant_access on insurer_memberships
  for all using (exists(select 1 from insurer_organizations io where io.id=insurer_organization_id
    and io.platform_organization_id=nullif(nullif(current_setting('request.jwt.claims',true),'')::jsonb->>'organization_id','')::uuid))
  with check (exists(select 1 from insurer_organizations io where io.id=insurer_organization_id
    and io.platform_organization_id=nullif(nullif(current_setting('request.jwt.claims',true),'')::jsonb->>'organization_id','')::uuid));
drop policy if exists insurer_audit_tenant_select on insurer_audit_events;
create policy insurer_audit_tenant_select on insurer_audit_events for select using
  (exists(select 1 from insurer_organizations io where io.id=insurer_organization_id
   and io.platform_organization_id=nullif(nullif(current_setting('request.jwt.claims',true),'')::jsonb->>'organization_id','')::uuid));
drop policy if exists insurer_policy_tenant_access on insurer_policy_verifications;
create policy insurer_policy_tenant_access on insurer_policy_verifications for all using
  (exists(select 1 from insurer_organizations io where io.id=insurer_organization_id
   and io.platform_organization_id=nullif(nullif(current_setting('request.jwt.claims',true),'')::jsonb->>'organization_id','')::uuid))
  with check (exists(select 1 from insurer_organizations io where io.id=insurer_organization_id
   and io.platform_organization_id=nullif(nullif(current_setting('request.jwt.claims',true),'')::jsonb->>'organization_id','')::uuid));
drop policy if exists insurer_evidence_tenant_access on insurer_evidence_objects;
create policy insurer_evidence_tenant_access on insurer_evidence_objects for all using
  (exists(select 1 from insurer_organizations io where io.id=insurer_organization_id
   and io.platform_organization_id=nullif(nullif(current_setting('request.jwt.claims',true),'')::jsonb->>'organization_id','')::uuid))
  with check (exists(select 1 from insurer_organizations io where io.id=insurer_organization_id
   and io.platform_organization_id=nullif(nullif(current_setting('request.jwt.claims',true),'')::jsonb->>'organization_id','')::uuid));
drop policy if exists insurer_integration_tenant_access on insurer_integration_registry;
create policy insurer_integration_tenant_access on insurer_integration_registry for all using
  (exists(select 1 from insurer_organizations io where io.id=insurer_organization_id
   and io.platform_organization_id=nullif(nullif(current_setting('request.jwt.claims',true),'')::jsonb->>'organization_id','')::uuid))
  with check (exists(select 1 from insurer_organizations io where io.id=insurer_organization_id
   and io.platform_organization_id=nullif(nullif(current_setting('request.jwt.claims',true),'')::jsonb->>'organization_id','')::uuid));

drop policy if exists insurer_claim_review_tenant_access on insurer_claim_review_controls;
create policy insurer_claim_review_tenant_access on insurer_claim_review_controls for all using
  (exists(select 1 from insurer_organizations io where io.id=insurer_organization_id
   and io.platform_organization_id=nullif(nullif(current_setting('request.jwt.claims',true),'')::jsonb->>'organization_id','')::uuid))
  with check (exists(select 1 from insurer_organizations io where io.id=insurer_organization_id
   and io.platform_organization_id=nullif(nullif(current_setting('request.jwt.claims',true),'')::jsonb->>'organization_id','')::uuid));

-- The browser/mobile clients cannot query these tables directly. All access goes
-- through the authenticated SIMTRACE API and its tenant/capability enforcement.
revoke all on insurer_organizations, insurer_memberships, insurer_audit_events,
  insurer_policy_verifications, insurer_evidence_objects, insurer_integration_registry,
  insurer_claim_review_controls from anon, authenticated;

-- Audit rows are append-only for ordinary application roles.
revoke update, delete, truncate on insurer_audit_events from anon, authenticated;

-- Provision insurer tenants from already registered insurance-type platform organizations.
-- Existing organizations remain the source of platform identity; no insurer is invented.
insert into insurer_organizations(platform_organization_id,legal_name,trading_name)
select o.id,o.name,o.name from organizations o
where o.type::text='insurance'
on conflict(platform_organization_id) do nothing;

-- Bootstrap only the recorded platform organization owner. This is not a blanket
-- platform-admin grant and does not create memberships for unrelated staff.
insert into insurer_memberships(insurer_organization_id,user_id,role_key,capabilities,status,activated_at)
select io.id,o.owner_user_id,'insurer_admin',
 '["insurance.organization.manage","insurance.members.invite","insurance.members.revoke","insurance.members.assign_role","insurance.policy.read","insurance.policy.verify","insurance.claim.read","insurance.claim.assign","insurance.claim.assess","insurance.claim.approve","insurance.claim.reject","insurance.claim.settle","insurance.evidence.read","insurance.evidence.upload","insurance.audit.read","insurance.integration.manage"]'::jsonb,
 'active',now()
from insurer_organizations io
join organizations o on o.id=io.platform_organization_id
where o.owner_user_id is not null
on conflict(insurer_organization_id,user_id) do nothing;


-- Protect audit integrity even when writes are made by the backend's database
-- role. Privilege revocation alone is insufficient when the API uses a service
-- database account with broader table grants.
create or replace function prevent_insurer_audit_mutation()
returns trigger language plpgsql as $$
begin
  raise exception 'insurer audit events are append-only'
    using errcode = '55000';
end;
$$;

drop trigger if exists insurer_audit_no_row_mutation on insurer_audit_events;
create trigger insurer_audit_no_row_mutation
  before update or delete on insurer_audit_events
  for each row execute function prevent_insurer_audit_mutation();

drop trigger if exists insurer_audit_no_truncate on insurer_audit_events;
create trigger insurer_audit_no_truncate
  before truncate on insurer_audit_events
  for each statement execute function prevent_insurer_audit_mutation();
