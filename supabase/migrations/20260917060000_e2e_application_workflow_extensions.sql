-- E2E application workflow extensions.
-- These records are ONLY for application domains not represented in the canonical
-- operational schema. Core devices/SIMs/cases/evidence/intelligence remain on
-- their dedicated canonical tables and repositories.
create table if not exists workflow_records (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references organizations(id) on delete cascade,
  namespace text not null,
  record_key text not null,
  status text not null default 'active',
  data jsonb not null default '{}',
  created_by uuid references users(id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique(organization_id, namespace, record_key)
);
create index if not exists idx_workflow_records_org_namespace on workflow_records(organization_id,namespace,updated_at desc);
alter table workflow_records enable row level security;
drop policy if exists workflow_records_org_member on workflow_records;
create policy workflow_records_org_member on workflow_records for all to authenticated using (organization_id = nullif(current_setting('request.jwt.claims', true)::jsonb->>'organization_id','')::uuid) with check (organization_id = nullif(current_setting('request.jwt.claims', true)::jsonb->>'organization_id','')::uuid);
revoke all on workflow_records from anon;
revoke all on workflow_records from authenticated;
