-- SIMTRACE Administration & Commercial Operations
-- Extends the canonical PostgreSQL ledger; never replaces identity, organization,
-- subscription or audit foundations. Amounts are integer minor units.

create table if not exists commercial_plan_entitlements (
  id uuid primary key default gen_random_uuid(),
  plan_id uuid not null references subscription_plans(id) on delete cascade,
  feature_key text not null,
  enabled boolean not null default false,
  quantity bigint,
  created_at timestamptz not null default now(),
  unique(plan_id, feature_key)
);

alter table subscription_plans add column if not exists target_customer_types text[] not null default array['personal','family','enterprise']::text[];
alter table subscription_plans add column if not exists trial_days integer not null default 0 check (trial_days between 0 and 365);
alter table subscription_plans add column if not exists currency text not null default 'KES';
alter table subscription_plans add column if not exists interval_count integer not null default 1 check (interval_count > 0);
alter table subscription_plans add column if not exists archived_at timestamptz;
alter table subscription_plans add column if not exists created_by uuid;
alter table subscription_plans add column if not exists activated_by uuid;

alter table subscriptions add column if not exists billing_interval text not null default 'monthly';
alter table subscriptions add column if not exists quantity integer not null default 1 check (quantity > 0);
alter table subscriptions add column if not exists cancel_at_period_end boolean not null default false;
alter table subscriptions add column if not exists grace_until timestamptz;
alter table subscriptions add column if not exists metadata jsonb not null default '{}';

create table if not exists commercial_billing_profiles (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null unique references organizations(id) on delete restrict,
  legal_name text,
  billing_email citext,
  phone text,
  address jsonb not null default '{}',
  tax_identifier text,
  tax_treatment text not null default 'unverified' check (tax_treatment in ('unverified','taxable','exempt','zero_rated','non_taxable')),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists commercial_invoices (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references organizations(id) on delete restrict,
  subscription_id uuid references subscriptions(id) on delete restrict,
  invoice_number text not null unique,
  status text not null default 'draft' check (status in ('draft','issued','partially_paid','paid','overdue','void','credited')),
  currency char(3) not null,
  period_start timestamptz,
  period_end timestamptz,
  subtotal_minor bigint not null default 0 check (subtotal_minor >= 0),
  discount_minor bigint not null default 0 check (discount_minor >= 0),
  tax_minor bigint not null default 0 check (tax_minor >= 0),
  total_minor bigint not null default 0 check (total_minor >= 0),
  amount_paid_minor bigint not null default 0 check (amount_paid_minor >= 0),
  due_at timestamptz,
  issued_at timestamptz,
  paid_at timestamptz,
  billing_snapshot jsonb not null default '{}',
  created_by uuid,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique(id, organization_id)
);
create index if not exists commercial_invoices_org_created_idx on commercial_invoices(organization_id, created_at desc);
create index if not exists commercial_invoices_due_idx on commercial_invoices(status, due_at) where status in ('issued','partially_paid','overdue');

create table if not exists commercial_invoice_items (
  id uuid primary key default gen_random_uuid(),
  invoice_id uuid not null references commercial_invoices(id) on delete restrict,
  description text not null,
  quantity numeric(18,4) not null default 1 check (quantity > 0),
  unit_amount_minor bigint not null check (unit_amount_minor >= 0),
  line_amount_minor bigint not null check (line_amount_minor >= 0),
  metadata jsonb not null default '{}'
);

create table if not exists commercial_payment_attempts (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references organizations(id) on delete restrict,
  invoice_id uuid references commercial_invoices(id) on delete restrict,
  provider text not null check (provider in ('sandbox','mpesa','stripe','bank','manual')),
  status text not null default 'initiated' check (status in ('initiated','pending','succeeded','failed','expired','cancelled')),
  amount_minor bigint not null check (amount_minor > 0),
  currency char(3) not null,
  idempotency_key text not null,
  provider_reference text,
  provider_transaction_id text,
  failure_code text,
  failure_message text,
  initiated_by uuid,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique(organization_id,idempotency_key),
  unique(provider,provider_transaction_id)
);
create index if not exists commercial_payment_attempts_org_idx on commercial_payment_attempts(organization_id, created_at desc);

create table if not exists commercial_payment_events (
  id uuid primary key default gen_random_uuid(),
  payment_attempt_id uuid not null references commercial_payment_attempts(id) on delete restrict,
  provider text not null,
  provider_event_id text not null,
  event_type text not null,
  verified boolean not null default false,
  payload_hash text not null,
  received_at timestamptz not null default now(),
  unique(provider,provider_event_id)
);

create table if not exists commercial_refunds (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references organizations(id) on delete restrict,
  payment_attempt_id uuid not null references commercial_payment_attempts(id) on delete restrict,
  amount_minor bigint not null check (amount_minor > 0),
  currency char(3) not null,
  reason text not null,
  status text not null default 'requested' check (status in ('requested','approved','processing','completed','rejected','failed')),
  requested_by uuid not null,
  approved_by uuid,
  provider_reference text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  check (approved_by is null or approved_by <> requested_by)
);

create table if not exists commercial_credit_notes (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references organizations(id) on delete restrict,
  invoice_id uuid not null references commercial_invoices(id) on delete restrict,
  credit_note_number text not null unique,
  amount_minor bigint not null check (amount_minor > 0),
  currency char(3) not null,
  reason text not null,
  issued_by uuid not null,
  created_at timestamptz not null default now()
);

create table if not exists commercial_reconciliation_runs (
  id uuid primary key default gen_random_uuid(),
  provider text not null,
  started_by uuid,
  status text not null default 'running' check (status in ('running','completed','failed')),
  started_at timestamptz not null default now(),
  completed_at timestamptz,
  summary jsonb not null default '{}'
);
create table if not exists commercial_reconciliation_exceptions (
  id uuid primary key default gen_random_uuid(),
  run_id uuid not null references commercial_reconciliation_runs(id) on delete restrict,
  organization_id uuid references organizations(id) on delete restrict,
  exception_type text not null,
  internal_reference text,
  provider_reference text,
  expected_minor bigint,
  observed_minor bigint,
  currency char(3),
  status text not null default 'open' check (status in ('open','investigating','resolved','dismissed')),
  assigned_to uuid,
  resolution_note text,
  created_at timestamptz not null default now(),
  resolved_at timestamptz
);

create table if not exists commercial_promotions (
  id uuid primary key default gen_random_uuid(),
  code citext not null unique,
  description text,
  discount_type text not null check (discount_type in ('percent','fixed')),
  discount_value bigint not null check (discount_value > 0),
  currency char(3),
  max_discount_minor bigint,
  max_redemptions integer,
  redemption_count integer not null default 0,
  eligible_plan_codes text[] not null default '{}',
  starts_at timestamptz not null,
  ends_at timestamptz not null,
  active boolean not null default false,
  created_by uuid not null,
  approved_by uuid,
  created_at timestamptz not null default now(),
  check (ends_at > starts_at),
  check (approved_by is null or approved_by <> created_by)
);
create table if not exists commercial_coupon_redemptions (
  id uuid primary key default gen_random_uuid(),
  promotion_id uuid not null references commercial_promotions(id) on delete restrict,
  organization_id uuid not null references organizations(id) on delete restrict,
  invoice_id uuid references commercial_invoices(id) on delete restrict,
  redeemed_at timestamptz not null default now(),
  unique(promotion_id,organization_id)
);

create table if not exists commercial_approval_requests (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid references organizations(id) on delete restrict,
  action_type text not null,
  resource_type text not null,
  resource_id text not null,
  payload jsonb not null,
  requested_by uuid not null,
  approved_by uuid,
  status text not null default 'pending' check (status in ('pending','approved','rejected','executed','expired')),
  expires_at timestamptz not null default now() + interval '24 hours',
  created_at timestamptz not null default now(),
  decided_at timestamptz,
  check (approved_by is null or approved_by <> requested_by)
);

create table if not exists commercial_audit_events (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid references organizations(id) on delete restrict,
  actor_user_id uuid,
  action text not null,
  resource_type text not null,
  resource_id text,
  before_state jsonb,
  after_state jsonb,
  ip_address inet,
  created_at timestamptz not null default now()
);
create index if not exists commercial_audit_org_idx on commercial_audit_events(organization_id,created_at desc);
create index if not exists commercial_audit_action_idx on commercial_audit_events(action,created_at desc);

-- Financial event and audit ledgers are append-only for application roles.
create or replace function simtrace_reject_financial_mutation() returns trigger language plpgsql as $$
begin raise exception 'Financial ledger records are append-only'; end; $$;
drop trigger if exists commercial_payment_events_immutable on commercial_payment_events;
create trigger commercial_payment_events_immutable before update or delete on commercial_payment_events for each row execute function simtrace_reject_financial_mutation();
drop trigger if exists commercial_audit_events_immutable on commercial_audit_events;
create trigger commercial_audit_events_immutable before update or delete on commercial_audit_events for each row execute function simtrace_reject_financial_mutation();

-- RLS is enabled; API service credentials must be used server-side only. Policies
-- intentionally remain closed until deployment-specific auth.uid() mapping is set.
alter table commercial_billing_profiles enable row level security;
alter table commercial_invoices enable row level security;
alter table commercial_invoice_items enable row level security;
alter table commercial_payment_attempts enable row level security;
alter table commercial_payment_events enable row level security;
alter table commercial_refunds enable row level security;
alter table commercial_credit_notes enable row level security;
alter table commercial_reconciliation_runs enable row level security;
alter table commercial_reconciliation_exceptions enable row level security;
alter table commercial_promotions enable row level security;
alter table commercial_coupon_redemptions enable row level security;
alter table commercial_approval_requests enable row level security;
alter table commercial_audit_events enable row level security;
alter table commercial_plan_entitlements enable row level security;

-- Platform-wide administrative roles are separate from organization memberships.
-- Bootstrap the first Super Admin through a controlled, reviewed SQL operation;
-- there is intentionally no self-service privilege escalation endpoint.
create table if not exists platform_user_roles (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references users(id) on delete restrict,
  role text not null check (role in ('super_admin','platform_admin','security_admin','finance_admin','billing_officer','customer_support','compliance_officer','auditor','institutional_manager')),
  active boolean not null default true,
  granted_by uuid references users(id) on delete set null,
  created_at timestamptz not null default now(),
  revoked_at timestamptz,
  unique(user_id,role)
);
create index if not exists platform_user_roles_active_idx on platform_user_roles(user_id,role) where active=true;
alter table platform_user_roles enable row level security;

create table if not exists commercial_subscription_events (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references organizations(id) on delete restrict,
  subscription_id uuid references subscriptions(id) on delete restrict,
  event_type text not null,
  actor_user_id uuid,
  previous_state jsonb,
  new_state jsonb,
  idempotency_key text,
  created_at timestamptz not null default now(),
  unique(organization_id,idempotency_key)
);
create index if not exists commercial_subscription_events_org_idx on commercial_subscription_events(organization_id,created_at desc);
alter table commercial_subscription_events enable row level security;
alter table commercial_invoices add column if not exists idempotency_key text;
create unique index if not exists commercial_invoice_org_idempotency_idx on commercial_invoices(organization_id,idempotency_key) where idempotency_key is not null;

-- Protect issued invoice facts and invoice lines from in-place edits. Status,
-- payment totals and paid_at may move only through server-side ledger workflows.
create or replace function simtrace_protect_issued_invoice() returns trigger language plpgsql as $$
begin
  if TG_OP='DELETE' then
    if old.status <> 'draft' then raise exception 'Issued invoices cannot be deleted; use a credit note or void workflow'; end if;
    return old;
  end if;
  if old.status <> 'draft' and (
    new.organization_id is distinct from old.organization_id or
    new.subscription_id is distinct from old.subscription_id or
    new.invoice_number is distinct from old.invoice_number or
    new.currency is distinct from old.currency or
    new.period_start is distinct from old.period_start or
    new.period_end is distinct from old.period_end or
    new.subtotal_minor is distinct from old.subtotal_minor or
    new.discount_minor is distinct from old.discount_minor or
    new.tax_minor is distinct from old.tax_minor or
    new.total_minor is distinct from old.total_minor or
    new.billing_snapshot is distinct from old.billing_snapshot
  ) then raise exception 'Issued invoice facts are immutable; use a credit note or adjustment'; end if;
  return new;
end; $$;
drop trigger if exists commercial_invoice_issued_immutable on commercial_invoices;
create trigger commercial_invoice_issued_immutable before update or delete on commercial_invoices for each row execute function simtrace_protect_issued_invoice();

create or replace function simtrace_protect_invoice_lines() returns trigger language plpgsql as $$
declare invoice_status text;
begin
  if TG_OP='DELETE' then
    select status into invoice_status from commercial_invoices where id=old.invoice_id;
  else
    select status into invoice_status from commercial_invoices where id=new.invoice_id;
  end if;
  if invoice_status <> 'draft' then raise exception 'Issued invoice lines are immutable'; end if;
  if TG_OP='DELETE' then return old; end if;
  return new;
end; $$;
drop trigger if exists commercial_invoice_lines_immutable on commercial_invoice_items;
create trigger commercial_invoice_lines_immutable before update or delete on commercial_invoice_items for each row execute function simtrace_protect_invoice_lines();

create or replace function simtrace_protect_subscription_events() returns trigger language plpgsql as $$
begin raise exception 'Subscription event history is append-only'; end; $$;
drop trigger if exists commercial_subscription_events_immutable on commercial_subscription_events;
create trigger commercial_subscription_events_immutable before update or delete on commercial_subscription_events for each row execute function simtrace_protect_subscription_events();

-- Bridge the existing persisted MongoDB login identity to the canonical UUID
-- identity used by organizations and commercial ledgers. Matching is based on
-- the authenticated account's verified-by-login identifier, not a client id.
alter table users add column if not exists legacy_user_id text;
create unique index if not exists users_legacy_user_id_uidx on users(legacy_user_id) where legacy_user_id is not null;
alter type organization_type add value if not exists 'family';

create table if not exists commercial_payment_providers (
  id uuid primary key default gen_random_uuid(),
  provider text not null check (provider in ('mpesa','stripe','bank','manual')),
  display_name text not null,
  environment text not null default 'sandbox' check (environment in ('sandbox','production')),
  status text not null default 'onboarding' check (status in ('onboarding','credentials_pending','sandbox_testing','sandbox_certified','production_pending','active','suspended','rejected')),
  merchant_reference text,
  credential_secret_ref text,
  callback_url text,
  enabled boolean not null default false,
  created_by uuid not null,
  reviewed_by uuid,
  last_verified_at timestamptz,
  metadata jsonb not null default '{}',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique(provider,environment),
  check (reviewed_by is null or reviewed_by <> created_by),
  check (enabled=false or (status='active' and environment='production' and reviewed_by is not null and last_verified_at is not null))
);
alter table commercial_payment_providers enable row level security;

create table if not exists commercial_tax_rules (
  id uuid primary key default gen_random_uuid(),
  country char(2) not null,
  region text,
  tax_code text not null,
  tax_type text not null check (tax_type in ('vat','gst','sales_tax','exempt','zero_rated','non_taxable')),
  rate_basis_points integer not null default 0 check (rate_basis_points between 0 and 10000),
  effective_from date not null,
  effective_to date,
  active boolean not null default false,
  legal_reference text,
  reviewed_by uuid,
  created_by uuid not null,
  created_at timestamptz not null default now(),
  check (effective_to is null or effective_to >= effective_from),
  check (reviewed_by is null or reviewed_by <> created_by)
);
create index if not exists commercial_tax_rules_effective_idx on commercial_tax_rules(country,region,effective_from,effective_to) where active=true;
alter table commercial_tax_rules enable row level security;

create table if not exists commercial_dunning_policies (
  id uuid primary key default gen_random_uuid(),
  name text not null,
  currency char(3),
  retry_offsets_days integer[] not null default array[1,3,7],
  grace_period_days integer not null default 7 check (grace_period_days between 0 and 90),
  suspend_after_days integer not null default 14 check (suspend_after_days between 1 and 180),
  active boolean not null default false,
  created_by uuid not null,
  approved_by uuid,
  created_at timestamptz not null default now(),
  check (approved_by is null or approved_by <> created_by)
);
alter table commercial_dunning_policies enable row level security;

create table if not exists commercial_revenue_entries (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references organizations(id) on delete restrict,
  invoice_id uuid references commercial_invoices(id) on delete restrict,
  payment_attempt_id uuid references commercial_payment_attempts(id) on delete restrict,
  entry_type text not null check (entry_type in ('recognized_revenue','deferred_revenue','refund','reversal','adjustment')),
  amount_minor bigint not null,
  currency char(3) not null,
  recognition_period_start date,
  recognition_period_end date,
  status text not null default 'pending_review' check (status in ('pending_review','approved','posted','reversed')),
  source_reference text not null,
  created_by uuid,
  approved_by uuid,
  created_at timestamptz not null default now(),
  check (approved_by is null or approved_by <> created_by)
);
create index if not exists commercial_revenue_entries_period_idx on commercial_revenue_entries(currency,recognition_period_start,recognition_period_end,status);
alter table commercial_revenue_entries enable row level security;


create or replace function simtrace_protect_payment_attempt() returns trigger language plpgsql as $$
begin
  if TG_OP='DELETE' then raise exception 'Payment attempts cannot be deleted'; end if;
  if new.organization_id is distinct from old.organization_id or new.invoice_id is distinct from old.invoice_id or new.provider is distinct from old.provider or new.amount_minor is distinct from old.amount_minor or new.currency is distinct from old.currency or new.idempotency_key is distinct from old.idempotency_key or new.initiated_by is distinct from old.initiated_by then
    raise exception 'Payment attempt facts are immutable';
  end if;
  return new;
end; $$;
drop trigger if exists commercial_payment_attempt_immutable on commercial_payment_attempts;
create trigger commercial_payment_attempt_immutable before update or delete on commercial_payment_attempts for each row execute function simtrace_protect_payment_attempt();

create or replace function simtrace_protect_credit_notes() returns trigger language plpgsql as $$
begin raise exception 'Credit note records are append-only'; end; $$;
drop trigger if exists commercial_credit_notes_immutable on commercial_credit_notes;
create trigger commercial_credit_notes_immutable before update or delete on commercial_credit_notes for each row execute function simtrace_protect_credit_notes();

create or replace function simtrace_protect_revenue_entries() returns trigger language plpgsql as $$
begin raise exception 'Revenue recognition entries are append-only'; end; $$;
drop trigger if exists commercial_revenue_entries_immutable on commercial_revenue_entries;
create trigger commercial_revenue_entries_immutable before update or delete on commercial_revenue_entries for each row execute function simtrace_protect_revenue_entries();


create or replace function simtrace_audit_platform_role_change() returns trigger language plpgsql as $$
declare role_row record;
begin
  if TG_OP='DELETE' then role_row:=old; else role_row:=new; end if;
  insert into commercial_audit_events(actor_user_id,action,resource_type,resource_id,before_state,after_state)
  values(coalesce(role_row.granted_by,role_row.user_id),case when TG_OP='INSERT' then 'platform_role.granted' when TG_OP='DELETE' then 'platform_role.deleted' else 'platform_role.updated' end,'platform_user_role',role_row.id::text,case when TG_OP='INSERT' then null else to_jsonb(old) end,case when TG_OP='DELETE' then null else to_jsonb(new) end);
  if TG_OP='DELETE' then return old; end if;
  return new;
end; $$;
drop trigger if exists platform_user_roles_audit on platform_user_roles;
create trigger platform_user_roles_audit after insert or update or delete on platform_user_roles for each row execute function simtrace_audit_platform_role_change();
alter table commercial_tax_rules add column if not exists currency char(3);
alter table commercial_tax_rules drop constraint if exists commercial_tax_rules_review_required;
alter table commercial_tax_rules add constraint commercial_tax_rules_review_required check (active=false or reviewed_by is not null);
alter table commercial_dunning_policies drop constraint if exists commercial_dunning_review_required;
alter table commercial_dunning_policies add constraint commercial_dunning_review_required check (active=false or approved_by is not null);
alter table commercial_promotions drop constraint if exists commercial_promotion_review_required;
alter table commercial_promotions add constraint commercial_promotion_review_required check (active=false or approved_by is not null);
alter table commercial_billing_profiles add column if not exists tax_review_reference text;

create unique index if not exists commercial_tax_rule_identity_uidx on commercial_tax_rules(country,coalesce(region,''),coalesce(currency,''),tax_code,effective_from);

create or replace function simtrace_protect_refund_facts() returns trigger language plpgsql as $$
begin
  if TG_OP='DELETE' then raise exception 'Refund requests cannot be deleted'; end if;
  if new.organization_id is distinct from old.organization_id or new.payment_attempt_id is distinct from old.payment_attempt_id or new.amount_minor is distinct from old.amount_minor or new.currency is distinct from old.currency or new.reason is distinct from old.reason or new.requested_by is distinct from old.requested_by then
    raise exception 'Refund request facts are immutable';
  end if;
  return new;
end; $$;
drop trigger if exists commercial_refund_facts_immutable on commercial_refunds;
create trigger commercial_refund_facts_immutable before update or delete on commercial_refunds for each row execute function simtrace_protect_refund_facts();

create or replace function simtrace_protect_active_tax_rule() returns trigger language plpgsql as $$
begin
  if TG_OP='DELETE' and old.active then raise exception 'Active tax rules cannot be deleted'; end if;
  if TG_OP='UPDATE' and old.active and (
    new.country is distinct from old.country or new.region is distinct from old.region or new.currency is distinct from old.currency or
    new.tax_code is distinct from old.tax_code or new.tax_type is distinct from old.tax_type or new.rate_basis_points is distinct from old.rate_basis_points or
    new.effective_from is distinct from old.effective_from or new.effective_to is distinct from old.effective_to or new.legal_reference is distinct from old.legal_reference
  ) then raise exception 'Active tax rule facts are immutable; create a new effective-dated rule'; end if;
  if TG_OP='DELETE' then return old; end if;
  return new;
end; $$;
drop trigger if exists commercial_tax_rule_immutable on commercial_tax_rules;
create trigger commercial_tax_rule_immutable before update or delete on commercial_tax_rules for each row execute function simtrace_protect_active_tax_rule();
