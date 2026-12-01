-- INFRA-09: immutable audit-chain metadata and security controls.
alter table audit_events add column if not exists previous_hash text;
alter table audit_events add column if not exists event_hash text;
alter table audit_events add column if not exists integrity_version integer not null default 1;

create unique index if not exists audit_events_event_hash_uq on audit_events(event_hash) where event_hash is not null;
create index if not exists audit_events_org_occurred_idx on audit_events(organization_id, occurred_at desc);

create table if not exists security_policy_versions (
  id uuid primary key default gen_random_uuid(),
  policy_key text not null,
  version integer not null,
  policy_hash text not null,
  effective_at timestamptz not null default now(),
  created_by uuid references users(id) on delete set null,
  unique(policy_key, version)
);

alter table security_policy_versions enable row level security;
drop policy if exists security_policy_versions_read on security_policy_versions;
create policy security_policy_versions_read on security_policy_versions for select to authenticated using (created_by = auth.uid() or created_by is null);

-- Prevent ordinary clients from mutating audit records through Supabase APIs.
alter table audit_events enable row level security;
drop policy if exists audit_events_org_read on audit_events;
create policy audit_events_org_read on audit_events for select to authenticated using (
  organization_id is not null and exists (
    select 1 from organization_memberships om where om.organization_id = audit_events.organization_id and om.user_id = auth.uid() and om.status = 'active'
  )
);
revoke insert, update, delete on audit_events from anon, authenticated;
