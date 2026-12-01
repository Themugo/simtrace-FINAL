-- SIMTRACE Business Commercial Completion
-- Additive only. Mapping rows are provisioned through the audited Super Admin workflow.
create table if not exists business_inspection_usage_ledger (
  id uuid primary key default gen_random_uuid(),
  commercial_organization_id uuid not null references organizations(id) on delete restrict,
  subscription_id uuid references subscriptions(id) on delete restrict,
  billing_period_start timestamptz,
  billing_period_end timestamptz,
  institutional_organization_id text not null,
  branch_id text,
  actor_user_id uuid references users(id) on delete set null,
  operation text not null check (operation in ('internal_verification','external_verification','report_generation')),
  resource_reference text not null,
  provider_reference text,
  idempotency_key text not null,
  units integer not null default 1 check (units > 0),
  outcome text not null check (outcome in ('reserved','consumed','reversed','failed')),
  created_at timestamptz not null default now(),
  settled_at timestamptz,
  reversed_at timestamptz,
  unique(commercial_organization_id, idempotency_key)
);
create index if not exists business_usage_org_period_idx on business_inspection_usage_ledger(commercial_organization_id,billing_period_start,billing_period_end);
create index if not exists business_usage_resource_idx on business_inspection_usage_ledger(resource_reference);

create table if not exists business_usage_adjustments (
  id uuid primary key default gen_random_uuid(),
  commercial_organization_id uuid not null references organizations(id) on delete restrict,
  usage_ledger_id uuid references business_inspection_usage_ledger(id) on delete restrict,
  units integer not null check (units <> 0),
  reason text not null,
  requested_by uuid not null references users(id),
  approved_by uuid references users(id),
  status text not null default 'pending' check(status in ('pending','approved','rejected','applied')),
  created_at timestamptz not null default now(),
  applied_at timestamptz,
  check (approved_by is null or approved_by <> requested_by)
);
