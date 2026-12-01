-- INFRA-10: production operations and governance records.
-- This migration stores governance metadata only; secrets and credentials never belong here.

create table if not exists deployment_releases (
  id uuid primary key default gen_random_uuid(),
  version text not null,
  commit_sha text not null,
  environment text not null check (environment in ('staging','production')),
  status text not null check (status in ('planned','approved','deployed','rolled_back','failed')),
  deployed_at timestamptz,
  deployed_by uuid references users(id) on delete set null,
  change_reference text,
  release_notes text,
  created_at timestamptz not null default now()
);

create index if not exists deployment_releases_env_time_idx
  on deployment_releases(environment, created_at desc);

create table if not exists production_changes (
  id uuid primary key default gen_random_uuid(),
  change_key text not null unique,
  title text not null,
  risk_level text not null check (risk_level in ('low','medium','high','emergency')),
  status text not null check (status in ('draft','approved','scheduled','implemented','rejected','rolled_back')),
  requested_by uuid references users(id) on delete set null,
  approved_by uuid references users(id) on delete set null,
  scheduled_for timestamptz,
  implemented_at timestamptz,
  rollback_plan text not null,
  validation_plan text not null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists production_changes_status_time_idx
  on production_changes(status, scheduled_for desc nulls last);

create table if not exists access_reviews (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid references organizations(id) on delete cascade,
  review_period_start date not null,
  review_period_end date not null,
  reviewer_user_id uuid references users(id) on delete set null,
  status text not null check (status in ('open','completed','exception')),
  exceptions_count integer not null default 0 check (exceptions_count >= 0),
  completed_at timestamptz,
  notes text,
  created_at timestamptz not null default now()
);

create index if not exists access_reviews_org_period_idx
  on access_reviews(organization_id, review_period_end desc);

create table if not exists privileged_account_reviews (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid references organizations(id) on delete cascade,
  user_id uuid references users(id) on delete cascade,
  reviewed_at timestamptz not null default now(),
  reviewer_user_id uuid references users(id) on delete set null,
  decision text not null check (decision in ('retain','reduce','revoke','suspend')),
  justification text not null
);

create index if not exists privileged_account_reviews_org_user_idx
  on privileged_account_reviews(organization_id, user_id, reviewed_at desc);

alter table deployment_releases enable row level security;
alter table production_changes enable row level security;
alter table access_reviews enable row level security;
alter table privileged_account_reviews enable row level security;

drop policy if exists deployment_releases_orgless_admin on deployment_releases;
drop policy if exists production_changes_orgless_admin on production_changes;
drop policy if exists access_reviews_org_member on access_reviews;
drop policy if exists privileged_account_reviews_org_member on privileged_account_reviews;

-- Deployment/change records are intentionally restricted to backend/service-role access.
-- Access-review records are tenant-scoped for authenticated members.
create policy access_reviews_org_member on access_reviews
  for select to authenticated
  using (organization_id is not null and public.is_org_member(organization_id));

create policy privileged_account_reviews_org_member on privileged_account_reviews
  for select to authenticated
  using (organization_id is not null and public.is_org_member(organization_id));

revoke insert, update, delete on deployment_releases from anon, authenticated;
revoke insert, update, delete on production_changes from anon, authenticated;
revoke insert, update, delete on access_reviews from anon, authenticated;
revoke insert, update, delete on privileged_account_reviews from anon, authenticated;

-- Audit retention is operationally governed rather than silently purged by a trigger.
-- Preserve the audit chain; archive through an approved, tested process before any deletion.
create table if not exists retention_policies (
  policy_key text primary key,
  retention_days integer not null check (retention_days > 0),
  archive_before_delete boolean not null default true,
  immutable boolean not null default false,
  approved_at timestamptz,
  approved_by uuid references users(id) on delete set null,
  updated_at timestamptz not null default now()
);

insert into retention_policies(policy_key, retention_days, archive_before_delete, immutable)
values
  ('audit_events', 2555, true, true),
  ('application_logs', 365, true, false),
  ('backup_snapshots', 90, true, false),
  ('access_review_records', 2555, true, false)
on conflict (policy_key) do nothing;
