-- SIMTRACE Commercial Runtime Certification — additive runtime primitives.
-- This migration does not enable live payment providers or grant support access.
-- All privileged workflows remain explicit, scoped and auditable.

create table if not exists commercial_plan_versions (
  id uuid primary key default gen_random_uuid(),
  plan_id uuid not null references subscription_plans(id) on delete restrict,
  version_number integer not null check (version_number > 0),
  snapshot jsonb not null,
  change_reason text not null,
  status text not null default 'draft' check (status in ('draft','pending_approval','approved','published','rejected')),
  created_by uuid not null references users(id) on delete restrict,
  approved_by uuid references users(id) on delete restrict,
  published_at timestamptz,
  created_at timestamptz not null default now(),
  unique(plan_id, version_number),
  check (approved_by is null or approved_by <> created_by),
  check (status <> 'published' or (approved_by is not null and published_at is not null))
);
create index if not exists commercial_plan_versions_plan_idx
  on commercial_plan_versions(plan_id, version_number desc);
alter table commercial_plan_versions enable row level security;

create table if not exists commercial_support_access_requests (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references organizations(id) on delete restrict,
  requester_user_id uuid not null references users(id) on delete restrict,
  approver_user_id uuid references users(id) on delete restrict,
  purpose text not null check (length(trim(purpose)) >= 10),
  scope text[] not null check (cardinality(scope) > 0),
  access_mode text not null default 'read_only' check (access_mode in ('read_only')),
  status text not null default 'requested' check (status in ('requested','approved','active','expired','revoked','rejected')),
  requested_at timestamptz not null default now(),
  approved_at timestamptz,
  starts_at timestamptz,
  expires_at timestamptz not null,
  revoked_at timestamptz,
  customer_visible_at timestamptz,
  check (approver_user_id is null or approver_user_id <> requester_user_id),
  check (expires_at > requested_at),
  check (status not in ('approved','active') or (approver_user_id is not null and approved_at is not null))
);
create index if not exists commercial_support_access_expiry_idx
  on commercial_support_access_requests(status, expires_at)
  where status in ('approved','active');
create index if not exists commercial_support_access_org_idx
  on commercial_support_access_requests(organization_id, requested_at desc);
alter table commercial_support_access_requests enable row level security;

create table if not exists commercial_provider_webhook_inbox (
  id uuid primary key default gen_random_uuid(),
  provider text not null check (provider in ('mpesa','stripe','bank','manual')),
  environment text not null check (environment in ('sandbox','production')),
  provider_event_id text not null,
  event_type text not null,
  payload_hash text not null,
  payload_redacted jsonb not null default '{}',
  signature_present boolean not null default false,
  signature_verified boolean not null default false,
  processing_status text not null default 'received' check (processing_status in ('received','verified','rejected','processed','failed')),
  payment_attempt_id uuid references commercial_payment_attempts(id) on delete restrict,
  received_at timestamptz not null default now(),
  processed_at timestamptz,
  failure_code text,
  unique(provider, environment, provider_event_id)
);
create index if not exists commercial_webhook_inbox_status_idx
  on commercial_provider_webhook_inbox(processing_status, received_at);
alter table commercial_provider_webhook_inbox enable row level security;

create table if not exists commercial_provider_settlement_rows (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references organizations(id) on delete restrict,
  provider text not null check (provider in ('mpesa','stripe','bank','manual')),
  environment text not null check (environment in ('sandbox','production')),
  statement_reference text not null,
  provider_transaction_id text,
  provider_reference text,
  amount_minor bigint not null,
  currency char(3) not null,
  transaction_status text not null,
  occurred_at timestamptz,
  imported_by uuid references users(id) on delete restrict,
  imported_at timestamptz not null default now(),
  matched_payment_attempt_id uuid references commercial_payment_attempts(id) on delete restrict,
  match_status text not null default 'unmatched' check (match_status in ('unmatched','matched','amount_mismatch','currency_mismatch','status_mismatch','duplicate')),
  metadata jsonb not null default '{}',
  unique(organization_id, provider, environment, statement_reference)
);
create index if not exists commercial_settlement_match_idx
  on commercial_provider_settlement_rows(provider, provider_transaction_id, provider_reference);
create index if not exists commercial_settlement_status_idx
  on commercial_provider_settlement_rows(match_status, imported_at);
alter table commercial_provider_settlement_rows enable row level security;

create table if not exists commercial_dunning_attempts (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references organizations(id) on delete restrict,
  subscription_id uuid not null references subscriptions(id) on delete restrict,
  invoice_id uuid not null references commercial_invoices(id) on delete restrict,
  attempt_number integer not null check (attempt_number > 0),
  scheduled_for timestamptz not null,
  status text not null default 'scheduled' check (status in ('scheduled','initiated','succeeded','failed','cancelled')),
  idempotency_key text not null unique,
  last_error text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique(invoice_id, attempt_number)
);
create index if not exists commercial_dunning_due_idx
  on commercial_dunning_attempts(status, scheduled_for)
  where status = 'scheduled';
alter table commercial_dunning_attempts enable row level security;

alter table commercial_invoices
  add column if not exists credited_minor bigint not null default 0
  check (credited_minor >= 0 and credited_minor <= total_minor);

create or replace function simtrace_protect_issued_invoice() returns trigger language plpgsql as $$
declare credit_total bigint;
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

  if new.credited_minor is distinct from old.credited_minor then
    select coalesce(sum(amount_minor),0) into credit_total
      from commercial_credit_notes where invoice_id=old.id;
    if new.credited_minor <> credit_total then
      raise exception 'Invoice credited balance must equal issued credit-note ledger total';
    end if;
  end if;
  return new;
end; $$;

create table if not exists commercial_credit_note_approvals (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references organizations(id) on delete restrict,
  invoice_id uuid not null references commercial_invoices(id) on delete restrict,
  credit_note_id uuid references commercial_credit_notes(id) on delete restrict,
  amount_minor bigint not null check (amount_minor > 0),
  currency char(3) not null,
  reason text not null,
  requested_by uuid not null references users(id) on delete restrict,
  decided_by uuid references users(id) on delete restrict,
  status text not null default 'requested' check (status in ('requested','approved','rejected','issued')),
  created_at timestamptz not null default now(),
  decided_at timestamptz,
  check (decided_by is null or decided_by <> requested_by)
);
create index if not exists commercial_credit_note_approval_org_idx
  on commercial_credit_note_approvals(organization_id, created_at desc);
alter table commercial_credit_note_approvals enable row level security;

-- Append-only provider evidence and settlement imports.
create or replace function simtrace_protect_provider_webhook_facts()
returns trigger language plpgsql as $$
begin
  if new.provider is distinct from old.provider
     or new.environment is distinct from old.environment
     or new.provider_event_id is distinct from old.provider_event_id
     or new.event_type is distinct from old.event_type
     or new.payload_hash is distinct from old.payload_hash
     or new.payload_redacted is distinct from old.payload_redacted
     or new.signature_present is distinct from old.signature_present
     or new.received_at is distinct from old.received_at then
    raise exception 'Provider webhook source evidence is immutable';
  end if;
  return new;
end; $$;

create or replace function simtrace_reject_provider_webhook_delete()
returns trigger language plpgsql as $$
begin
  raise exception 'Provider webhook evidence cannot be deleted';
end; $$;

drop trigger if exists commercial_provider_webhook_immutable on commercial_provider_webhook_inbox;
create trigger commercial_provider_webhook_immutable
before update on commercial_provider_webhook_inbox
for each row execute function simtrace_protect_provider_webhook_facts();
drop trigger if exists commercial_provider_webhook_no_delete on commercial_provider_webhook_inbox;
create trigger commercial_provider_webhook_no_delete
before delete on commercial_provider_webhook_inbox
for each row execute function simtrace_reject_provider_webhook_delete();

drop trigger if exists commercial_provider_settlement_immutable on commercial_provider_settlement_rows;
create trigger commercial_provider_settlement_immutable
before delete on commercial_provider_settlement_rows
for each row execute function simtrace_reject_commercial_evidence_mutation();

create or replace function simtrace_protect_settlement_facts()
returns trigger language plpgsql as $$
begin
  if new.organization_id is distinct from old.organization_id
     or new.imported_by is distinct from old.imported_by
     or new.provider is distinct from old.provider
     or new.environment is distinct from old.environment
     or new.statement_reference is distinct from old.statement_reference
     or new.provider_transaction_id is distinct from old.provider_transaction_id
     or new.provider_reference is distinct from old.provider_reference
     or new.amount_minor is distinct from old.amount_minor
     or new.currency is distinct from old.currency
     or new.transaction_status is distinct from old.transaction_status
     or new.occurred_at is distinct from old.occurred_at
     or new.metadata is distinct from old.metadata then
    raise exception 'Settlement source facts are immutable';
  end if;
  return new;
end; $$;
drop trigger if exists commercial_provider_settlement_facts_immutable on commercial_provider_settlement_rows;
create trigger commercial_provider_settlement_facts_immutable
before update on commercial_provider_settlement_rows
for each row execute function simtrace_protect_settlement_facts();

create or replace function simtrace_protect_plan_version_snapshot()
returns trigger language plpgsql as $$
begin
  if new.plan_id is distinct from old.plan_id
     or new.version_number is distinct from old.version_number
     or new.snapshot is distinct from old.snapshot
     or new.change_reason is distinct from old.change_reason
     or new.created_by is distinct from old.created_by then
    raise exception 'Plan version snapshots are immutable';
  end if;
  return new;
end; $$;
drop trigger if exists commercial_plan_version_snapshot_immutable on commercial_plan_versions;
create trigger commercial_plan_version_snapshot_immutable
before update on commercial_plan_versions
for each row execute function simtrace_protect_plan_version_snapshot();

-- No permissive RLS policies are added here. Deployment must map auth.uid() to
-- canonical users and test the actual Supabase/PostgreSQL role topology first.


create or replace function simtrace_protect_support_access_request()
returns trigger language plpgsql as $$
begin
  if new.organization_id is distinct from old.organization_id
     or new.requester_user_id is distinct from old.requester_user_id
     or new.purpose is distinct from old.purpose
     or new.scope is distinct from old.scope
     or new.access_mode is distinct from old.access_mode
     or new.requested_at is distinct from old.requested_at
     or new.expires_at is distinct from old.expires_at then
    raise exception 'Support access request scope and origin are immutable';
  end if;
  return new;
end; $$;
drop trigger if exists commercial_support_access_request_facts_immutable on commercial_support_access_requests;
create trigger commercial_support_access_request_facts_immutable
before update on commercial_support_access_requests
for each row execute function simtrace_protect_support_access_request();

create or replace function simtrace_protect_credit_note_approval_facts()
returns trigger language plpgsql as $$
begin
  if new.organization_id is distinct from old.organization_id
     or new.invoice_id is distinct from old.invoice_id
     or new.amount_minor is distinct from old.amount_minor
     or new.currency is distinct from old.currency
     or new.reason is distinct from old.reason
     or new.requested_by is distinct from old.requested_by
     or new.created_at is distinct from old.created_at then
    raise exception 'Credit note approval request facts are immutable';
  end if;
  return new;
end; $$;
drop trigger if exists commercial_credit_note_approval_facts_immutable on commercial_credit_note_approvals;
create trigger commercial_credit_note_approval_facts_immutable
before update on commercial_credit_note_approvals
for each row execute function simtrace_protect_credit_note_approval_facts();

create or replace function simtrace_protect_dunning_attempt_facts()
returns trigger language plpgsql as $$
begin
  if new.organization_id is distinct from old.organization_id
     or new.subscription_id is distinct from old.subscription_id
     or new.invoice_id is distinct from old.invoice_id
     or new.attempt_number is distinct from old.attempt_number
     or new.scheduled_for is distinct from old.scheduled_for
     or new.idempotency_key is distinct from old.idempotency_key
     or new.created_at is distinct from old.created_at then
    raise exception 'Dunning attempt identity and schedule are immutable';
  end if;
  return new;
end; $$;
drop trigger if exists commercial_dunning_attempt_facts_immutable on commercial_dunning_attempts;
create trigger commercial_dunning_attempt_facts_immutable
before update on commercial_dunning_attempts
for each row execute function simtrace_protect_dunning_attempt_facts();
