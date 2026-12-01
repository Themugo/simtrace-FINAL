-- SIMTRACE final commercial completion foundation.
-- Additive only: preserves existing invoice/payment facts and closed-by-default RLS.
begin;

alter table commercial_provider_webhook_inbox
  add column if not exists payload_ciphertext text,
  add column if not exists payload_nonce text,
  add column if not exists payload_auth_tag text,
  add column if not exists failure_code text;

alter table commercial_payment_attempts
  add column if not exists provider_environment text not null default 'sandbox'
    check (provider_environment in ('sandbox','production')),
  add column if not exists provider_checkout_url text,
  add column if not exists provider_metadata jsonb not null default '{}';

alter table commercial_refunds
  add column if not exists idempotency_key text,
  add column if not exists provider_transaction_reference text,
  add column if not exists provider_status text,
  add column if not exists provider_response jsonb not null default '{}',
  add column if not exists failure_code text,
  add column if not exists executed_at timestamptz,
  add column if not exists completed_at timestamptz,
  add column if not exists execution_attempts integer not null default 0 check (execution_attempts >= 0);
create unique index if not exists commercial_refund_idempotency_uidx
  on commercial_refunds(idempotency_key) where idempotency_key is not null;

alter table commercial_plan_versions
  add column if not exists scheduled_for timestamptz,
  add column if not exists published_by uuid references users(id) on delete restrict,
  add column if not exists approved_at timestamptz,
  add column if not exists superseded_at timestamptz,
  add column if not exists archived_at timestamptz,
  add column if not exists snapshot_sha256 text;
alter table commercial_plan_versions drop constraint if exists commercial_plan_versions_status_check;
alter table commercial_plan_versions
  add constraint commercial_plan_versions_status_check
  check (status in ('draft','pending_approval','approved','scheduled','published','superseded','archived','rejected'));
alter table commercial_plan_versions
  add constraint commercial_plan_versions_publish_guard
  check (status not in ('published','superseded','archived') or
         (approved_by is not null and published_at is not null and published_by is not null));
alter table subscription_plans
  add column if not exists current_version_id uuid references commercial_plan_versions(id) on delete restrict;
alter table subscriptions
  add column if not exists plan_version_id uuid references commercial_plan_versions(id) on delete restrict;
alter table commercial_invoices
  add column if not exists plan_version_id uuid references commercial_plan_versions(id) on delete restrict;

create or replace function simtrace_protect_invoice_plan_version()
returns trigger language plpgsql as $$
begin
  if old.status <> 'draft' and new.plan_version_id is distinct from old.plan_version_id then
    raise exception 'Issued invoice plan version is immutable';
  end if;
  return new;
end; $$;
drop trigger if exists commercial_invoice_plan_version_immutable on commercial_invoices;
create trigger commercial_invoice_plan_version_immutable
before update on commercial_invoices
for each row execute function simtrace_protect_invoice_plan_version();

alter table commercial_promotions
  add column if not exists max_per_organization integer not null default 1 check (max_per_organization > 0),
  add column if not exists minimum_invoice_minor bigint not null default 0 check (minimum_invoice_minor >= 0),
  add column if not exists first_purchase_only boolean not null default false,
  add column if not exists eligible_customer_types text[] not null default '{}',
  add column if not exists stackable boolean not null default false,
  add column if not exists trial_extension_days integer not null default 0 check (trial_extension_days between 0 and 365),
  add column if not exists updated_at timestamptz not null default now();
alter table commercial_coupon_redemptions
  add column if not exists discount_minor bigint not null default 0 check (discount_minor >= 0),
  add column if not exists currency char(3),
  add column if not exists promotion_snapshot jsonb not null default '{}',
  add column if not exists redeemed_by uuid references users(id) on delete restrict;
alter table commercial_coupon_redemptions
  drop constraint if exists commercial_coupon_redemptions_promotion_id_organization_id_key;
create unique index if not exists commercial_coupon_redemption_invoice_uidx
  on commercial_coupon_redemptions(promotion_id,organization_id,invoice_id)
  where invoice_id is not null;
alter table commercial_promotions
  drop constraint if exists commercial_promotion_percent_limit;
alter table commercial_promotions
  add constraint commercial_promotion_percent_limit
  check (discount_type <> 'percent' or discount_value between 1 and 100);

alter table commercial_invoices
  add column if not exists pdf_storage_key text,
  add column if not exists pdf_sha256 text,
  add column if not exists pdf_generated_at timestamptz,
  add column if not exists email_delivery_status text not null default 'not_requested'
    check (email_delivery_status in ('not_requested','queued','sent','failed')),
  add column if not exists email_delivery_attempts integer not null default 0 check (email_delivery_attempts >= 0);

alter table commercial_dunning_attempts
  add column if not exists notification_event_id text,
  add column if not exists provider_payment_attempt_id uuid references commercial_payment_attempts(id) on delete restrict,
  add column if not exists completed_at timestamptz;

create table if not exists commercial_provider_reversal_requests (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references organizations(id) on delete restrict,
  payment_attempt_id uuid not null references commercial_payment_attempts(id) on delete restrict,
  provider text not null check (provider in ('mpesa','stripe','bank')),
  amount_minor bigint not null check (amount_minor > 0),
  currency char(3) not null,
  reason text not null check (length(trim(reason)) >= 5),
  status text not null default 'requested'
    check (status in ('requested','approved','processing','completed','failed','rejected')),
  requested_by uuid not null references users(id) on delete restrict,
  approved_by uuid references users(id) on delete restrict,
  provider_reference text,
  provider_transaction_reference text,
  provider_response jsonb not null default '{}',
  idempotency_key text not null unique,
  failure_code text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  completed_at timestamptz,
  check (approved_by is null or approved_by <> requested_by)
);
create index if not exists commercial_reversal_org_idx
  on commercial_provider_reversal_requests(organization_id,created_at desc);
alter table commercial_provider_reversal_requests enable row level security;

create table if not exists commercial_invoice_documents (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references organizations(id) on delete restrict,
  invoice_id uuid references commercial_invoices(id) on delete restrict,
  credit_note_id uuid references commercial_credit_notes(id) on delete restrict,
  document_type text not null check (document_type in ('invoice','credit_note')),
  document_version integer not null default 1 check (document_version > 0),
  storage_key text not null,
  sha256 text not null,
  mime_type text not null default 'application/pdf',
  byte_length bigint not null check (byte_length > 0),
  generated_at timestamptz not null default now(),
  generated_by uuid references users(id) on delete restrict,
  unique(document_type,invoice_id,credit_note_id,document_version),
  check ((invoice_id is not null)::int + (credit_note_id is not null)::int = 1)
);
create index if not exists commercial_invoice_documents_org_idx
  on commercial_invoice_documents(organization_id,generated_at desc);
alter table commercial_invoice_documents enable row level security;

create table if not exists commercial_document_deliveries (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references organizations(id) on delete restrict,
  document_id uuid not null references commercial_invoice_documents(id) on delete restrict,
  recipient_user_id uuid references users(id) on delete restrict,
  recipient_email citext not null,
  status text not null default 'queued' check (status in ('queued','sending','sent','failed','delivery_unknown','cancelled')),
  idempotency_key text not null unique,
  provider_message_id text,
  attempt_count integer not null default 0 check (attempt_count >= 0),
  last_error_code text,
  next_attempt_at timestamptz not null default now(),
  sent_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index if not exists commercial_document_delivery_due_idx
  on commercial_document_deliveries(status,next_attempt_at) where status in ('queued','failed');
alter table commercial_document_deliveries enable row level security;

create table if not exists commercial_accounting_mappings (
  id uuid primary key default gen_random_uuid(),
  provider text not null,
  source_account text not null,
  target_account text not null,
  currency char(3),
  active boolean not null default false,
  created_by uuid not null references users(id) on delete restrict,
  approved_by uuid references users(id) on delete restrict,
  created_at timestamptz not null default now(),
  check (approved_by is null or approved_by <> created_by),
  unique(provider,source_account,currency)
);
alter table commercial_accounting_mappings enable row level security;
alter table commercial_accounting_mappings drop constraint if exists commercial_accounting_mapping_approval_guard;
alter table commercial_accounting_mappings
  add constraint commercial_accounting_mapping_approval_guard
  check (active=false or approved_by is not null);

create table if not exists commercial_accounting_exports (
  id uuid primary key default gen_random_uuid(),
  provider text not null,
  period_start date not null,
  period_end date not null,
  status text not null default 'prepared' check (status in ('prepared','approved','exporting','exported','failed','cancelled')),
  currency char(3),
  export_hash text not null unique,
  row_count integer not null default 0 check (row_count >= 0),
  created_by uuid not null references users(id) on delete restrict,
  approved_by uuid references users(id) on delete restrict,
  external_reference text,
  failure_code text,
  created_at timestamptz not null default now(),
  exported_at timestamptz,
  check (period_end >= period_start),
  check (approved_by is null or approved_by <> created_by)
);
create index if not exists commercial_accounting_exports_period_idx
  on commercial_accounting_exports(period_start,period_end,status);
alter table commercial_accounting_exports enable row level security;
alter table commercial_accounting_exports drop constraint if exists commercial_accounting_export_approval_guard;
alter table commercial_accounting_exports
  add constraint commercial_accounting_export_approval_guard
  check (status not in ('approved','exporting','exported') or approved_by is not null);

create table if not exists commercial_accounting_export_rows (
  id uuid primary key default gen_random_uuid(),
  export_id uuid not null references commercial_accounting_exports(id) on delete restrict,
  source_type text not null,
  source_id text not null,
  account_code text not null,
  debit_minor bigint not null default 0 check (debit_minor >= 0),
  credit_minor bigint not null default 0 check (credit_minor >= 0),
  currency char(3) not null,
  memo text not null,
  unique(export_id,source_type,source_id,account_code),
  check ((debit_minor = 0) <> (credit_minor = 0))
);
alter table commercial_accounting_export_rows enable row level security;

create table if not exists commercial_finance_periods (
  id uuid primary key default gen_random_uuid(),
  period_start date not null,
  period_end date not null,
  status text not null default 'open' check (status in ('open','review','closed','reopened')),
  opened_by uuid references users(id) on delete restrict,
  closed_by uuid references users(id) on delete restrict,
  closed_at timestamptz,
  close_note text,
  created_at timestamptz not null default now(),
  unique(period_start,period_end),
  check (period_end >= period_start)
);
alter table commercial_finance_periods
  add column if not exists reopened_by uuid references users(id) on delete restrict,
  add column if not exists reopened_at timestamptz,
  add column if not exists reopen_note text;
alter table commercial_finance_periods enable row level security;

-- Composite tenant foreign keys prevent a valid row ID from another organization
-- being attached to a tenant-scoped record.
alter table subscriptions drop constraint if exists subscriptions_id_organization_id_key;
alter table subscriptions add constraint subscriptions_id_organization_id_key unique(id,organization_id);
alter table commercial_payment_attempts drop constraint if exists commercial_payment_attempts_id_organization_id_key;
alter table commercial_payment_attempts add constraint commercial_payment_attempts_id_organization_id_key unique(id,organization_id);
alter table commercial_credit_notes drop constraint if exists commercial_credit_notes_id_organization_id_key;
alter table commercial_credit_notes add constraint commercial_credit_notes_id_organization_id_key unique(id,organization_id);
alter table commercial_invoice_documents drop constraint if exists commercial_invoice_documents_id_organization_id_key;
alter table commercial_invoice_documents add constraint commercial_invoice_documents_id_organization_id_key unique(id,organization_id);

alter table commercial_payment_attempts drop constraint if exists commercial_payment_attempts_invoice_org_fk;
alter table commercial_payment_attempts add constraint commercial_payment_attempts_invoice_org_fk
  foreign key(invoice_id,organization_id) references commercial_invoices(id,organization_id) on delete restrict;
alter table commercial_invoices drop constraint if exists commercial_invoices_subscription_org_fk;
alter table commercial_invoices add constraint commercial_invoices_subscription_org_fk
  foreign key(subscription_id,organization_id) references subscriptions(id,organization_id) on delete restrict;
alter table commercial_refunds drop constraint if exists commercial_refunds_payment_org_fk;
alter table commercial_refunds add constraint commercial_refunds_payment_org_fk
  foreign key(payment_attempt_id,organization_id) references commercial_payment_attempts(id,organization_id) on delete restrict;
alter table commercial_provider_reversal_requests drop constraint if exists commercial_reversal_payment_org_fk;
alter table commercial_provider_reversal_requests add constraint commercial_reversal_payment_org_fk
  foreign key(payment_attempt_id,organization_id) references commercial_payment_attempts(id,organization_id) on delete restrict;
alter table commercial_coupon_redemptions drop constraint if exists commercial_coupon_redemptions_invoice_org_fk;
alter table commercial_coupon_redemptions add constraint commercial_coupon_redemptions_invoice_org_fk
  foreign key(invoice_id,organization_id) references commercial_invoices(id,organization_id) on delete restrict;
alter table commercial_dunning_attempts drop constraint if exists commercial_dunning_attempts_invoice_org_fk;
alter table commercial_dunning_attempts add constraint commercial_dunning_attempts_invoice_org_fk
  foreign key(invoice_id,organization_id) references commercial_invoices(id,organization_id) on delete restrict;
alter table commercial_dunning_attempts drop constraint if exists commercial_dunning_attempts_subscription_org_fk;
alter table commercial_dunning_attempts add constraint commercial_dunning_attempts_subscription_org_fk
  foreign key(subscription_id,organization_id) references subscriptions(id,organization_id) on delete restrict;
alter table commercial_invoice_documents drop constraint if exists commercial_invoice_documents_invoice_org_fk;
alter table commercial_invoice_documents add constraint commercial_invoice_documents_invoice_org_fk
  foreign key(invoice_id,organization_id) references commercial_invoices(id,organization_id) on delete restrict;
alter table commercial_invoice_documents drop constraint if exists commercial_invoice_documents_credit_note_org_fk;
alter table commercial_invoice_documents add constraint commercial_invoice_documents_credit_note_org_fk
  foreign key(credit_note_id,organization_id) references commercial_credit_notes(id,organization_id) on delete restrict;
alter table commercial_document_deliveries drop constraint if exists commercial_document_deliveries_document_org_fk;
alter table commercial_document_deliveries add constraint commercial_document_deliveries_document_org_fk
  foreign key(document_id,organization_id) references commercial_invoice_documents(id,organization_id) on delete restrict;
alter table commercial_credit_note_approvals drop constraint if exists commercial_credit_approval_invoice_org_fk;
alter table commercial_credit_note_approvals add constraint commercial_credit_approval_invoice_org_fk
  foreign key(invoice_id,organization_id) references commercial_invoices(id,organization_id) on delete restrict;
alter table commercial_credit_note_approvals drop constraint if exists commercial_credit_approval_note_org_fk;
alter table commercial_credit_note_approvals add constraint commercial_credit_approval_note_org_fk
  foreign key(credit_note_id,organization_id) references commercial_credit_notes(id,organization_id) on delete restrict;

-- Restricted database roles can access tenant records only after a trusted
-- transaction sets app.current_organization_id. Missing context fails closed.
drop policy if exists commercial_reversal_tenant_scope on commercial_provider_reversal_requests;
create policy commercial_reversal_tenant_scope on commercial_provider_reversal_requests
  for all using (organization_id = nullif(current_setting('app.current_organization_id',true),'')::uuid)
  with check (organization_id = nullif(current_setting('app.current_organization_id',true),'')::uuid);

drop policy if exists commercial_invoice_documents_tenant_scope on commercial_invoice_documents;
create policy commercial_invoice_documents_tenant_scope on commercial_invoice_documents
  for all using (organization_id = nullif(current_setting('app.current_organization_id',true),'')::uuid)
  with check (organization_id = nullif(current_setting('app.current_organization_id',true),'')::uuid);

drop policy if exists commercial_document_deliveries_tenant_scope on commercial_document_deliveries;
create policy commercial_document_deliveries_tenant_scope on commercial_document_deliveries
  for all using (organization_id = nullif(current_setting('app.current_organization_id',true),'')::uuid)
  with check (organization_id = nullif(current_setting('app.current_organization_id',true),'')::uuid);

drop policy if exists commercial_accounting_mappings_platform_scope on commercial_accounting_mappings;
create policy commercial_accounting_mappings_platform_scope on commercial_accounting_mappings
  for all using (current_setting('app.is_platform_admin',true)='true')
  with check (current_setting('app.is_platform_admin',true)='true');

drop policy if exists commercial_accounting_exports_platform_scope on commercial_accounting_exports;
create policy commercial_accounting_exports_platform_scope on commercial_accounting_exports
  for all using (current_setting('app.is_platform_admin',true)='true')
  with check (current_setting('app.is_platform_admin',true)='true');

drop policy if exists commercial_accounting_export_rows_platform_scope on commercial_accounting_export_rows;
create policy commercial_accounting_export_rows_platform_scope on commercial_accounting_export_rows
  for all using (current_setting('app.is_platform_admin',true)='true')
  with check (current_setting('app.is_platform_admin',true)='true');

drop policy if exists commercial_finance_periods_platform_scope on commercial_finance_periods;
create policy commercial_finance_periods_platform_scope on commercial_finance_periods
  for all using (current_setting('app.is_platform_admin',true)='true')
  with check (current_setting('app.is_platform_admin',true)='true');

-- The backend's privileged server role must remain server-only and must still
-- apply organization predicates in every request. Restricted roles are used by
-- the RLS certification harness below; browser/mobile clients never connect here.

commit;
