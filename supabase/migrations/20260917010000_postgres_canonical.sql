create extension if not exists pgcrypto;
create extension if not exists citext;
create extension if not exists postgis;

do $$ begin create type organization_type as enum ('personal','telecom','law_enforcement','insurance','enterprise','reseller'); exception when duplicate_object then null; end $$;
do $$ begin create type organization_status as enum ('active','suspended','pending'); exception when duplicate_object then null; end $$;
do $$ begin create type membership_status as enum ('invited','active','suspended','removed'); exception when duplicate_object then null; end $$;
do $$ begin create type case_status as enum ('open','in_progress','closed','archived'); exception when duplicate_object then null; end $$;
do $$ begin create type evidence_status as enum ('active','sealed','quarantined','archived'); exception when duplicate_object then null; end $$;
do $$ begin create type alert_status as enum ('new','under_review','confirmed','dismissed'); exception when duplicate_object then null; end $$;
do $$ begin create type subscription_status as enum ('trialing','active','past_due','cancelled','expired'); exception when duplicate_object then null; end $$;

create table if not exists organizations (
 id uuid primary key default gen_random_uuid(),
 name text not null,
 slug citext not null unique,
 type organization_type not null default 'enterprise',
 status organization_status not null default 'active',
 owner_user_id uuid,
 created_at timestamptz not null default now(),
 updated_at timestamptz not null default now()
);

create table if not exists users (
 id uuid primary key,
 email citext unique,
 phone text unique,
 display_name text,
 avatar_url text,
 status text not null default 'active',
 created_at timestamptz not null default now(),
 updated_at timestamptz not null default now()
);

alter table organizations drop constraint if exists organizations_owner_user_id_fkey;
alter table organizations add constraint organizations_owner_user_id_fkey foreign key (owner_user_id) references users(id) on delete set null;

create table if not exists roles (
 id uuid primary key default gen_random_uuid(),
 organization_id uuid references organizations(id) on delete cascade,
 name text not null,
 description text,
 is_system boolean not null default false,
 created_at timestamptz not null default now(),
 unique (organization_id,name)
);
create table if not exists permissions (
 id uuid primary key default gen_random_uuid(),
 key text not null unique,
 description text
);
create table if not exists role_permissions (
 role_id uuid not null references roles(id) on delete cascade,
 permission_id uuid not null references permissions(id) on delete cascade,
 primary key(role_id,permission_id)
);
create table if not exists organization_memberships (
 id uuid primary key default gen_random_uuid(),
 organization_id uuid not null references organizations(id) on delete cascade,
 user_id uuid not null references users(id) on delete cascade,
 role_id uuid references roles(id) on delete set null,
 status membership_status not null default 'active',
 joined_at timestamptz,
 created_at timestamptz not null default now(),
 unique(organization_id,user_id)
);

create table if not exists cases (
 id uuid primary key default gen_random_uuid(),
 organization_id uuid not null references organizations(id) on delete cascade,
 case_number text not null,
 title text not null,
 description text,
 status case_status not null default 'open',
 priority text not null default 'medium',
 opened_by uuid references users(id) on delete set null,
 opened_at timestamptz not null default now(),
 closed_at timestamptz,
 metadata jsonb not null default '{}',
 created_at timestamptz not null default now(),
 updated_at timestamptz not null default now(),
 unique(organization_id,case_number)
);
create table if not exists case_members (
 case_id uuid not null references cases(id) on delete cascade,
 user_id uuid not null references users(id) on delete cascade,
 role text not null default 'member',
 created_at timestamptz not null default now(),
 primary key(case_id,user_id)
);

create table if not exists investigations (
 id uuid primary key default gen_random_uuid(),
 organization_id uuid not null references organizations(id) on delete cascade,
 case_id uuid references cases(id) on delete set null,
 title text not null,
 status text not null default 'active',
 lead_user_id uuid references users(id) on delete set null,
 objective text,
 metadata jsonb not null default '{}',
 created_at timestamptz not null default now(),
 updated_at timestamptz not null default now()
);

create table if not exists evidence (
 id uuid primary key default gen_random_uuid(),
 organization_id uuid not null references organizations(id) on delete cascade,
 case_id uuid references cases(id) on delete set null,
 investigation_id uuid references investigations(id) on delete set null,
 evidence_number text not null,
 evidence_type text not null,
 title text,
 description text,
 status evidence_status not null default 'active',
 storage_uri text,
 original_sha256 text,
 current_sha256 text,
 operator_id uuid references users(id) on delete set null,
 acquired_at timestamptz,
 metadata jsonb not null default '{}',
 created_at timestamptz not null default now(),
 updated_at timestamptz not null default now(),
 unique(organization_id,evidence_number)
);
create table if not exists evidence_versions (
 id uuid primary key default gen_random_uuid(),
 organization_id uuid not null references organizations(id) on delete cascade,
 evidence_id uuid not null references evidence(id) on delete cascade,
 version_no integer not null,
 sha256 text not null,
 storage_uri text,
 mime_type text,
 byte_size bigint,
 created_by uuid references users(id) on delete set null,
 created_at timestamptz not null default now(),
 metadata jsonb not null default '{}',
 unique(evidence_id,version_no),
 unique(evidence_id,sha256)
);
create table if not exists evidence_custody_events (
 id uuid primary key default gen_random_uuid(),
 organization_id uuid not null references organizations(id) on delete cascade,
 evidence_id uuid not null references evidence(id) on delete cascade,
 evidence_version_id uuid references evidence_versions(id) on delete set null,
 actor_user_id uuid references users(id) on delete set null,
 action text not null,
 occurred_at timestamptz not null default now(),
 ip_address inet,
 metadata jsonb not null default '{}'
);

create table if not exists devices (
 id uuid primary key default gen_random_uuid(),
 organization_id uuid not null references organizations(id) on delete cascade,
 device_key text not null,
 imei text,
 manufacturer text,
 model text,
 serial_number text,
 status text not null default 'active',
 risk_score numeric(5,2) not null default 0,
 metadata jsonb not null default '{}',
 created_at timestamptz not null default now(),
 updated_at timestamptz not null default now(),
 unique(organization_id,device_key)
);
create table if not exists sims (
 id uuid primary key default gen_random_uuid(),
 organization_id uuid not null references organizations(id) on delete cascade,
 tracking_id text not null,
 iccid text,
 imsi text,
 msisdn text,
 operator_id uuid,
 status text not null default 'active',
 metadata jsonb not null default '{}',
 created_at timestamptz not null default now(),
 updated_at timestamptz not null default now(),
 unique(organization_id,tracking_id)
);
create table if not exists device_sim_assignments (
 id uuid primary key default gen_random_uuid(),
 organization_id uuid not null references organizations(id) on delete cascade,
 device_id uuid not null references devices(id) on delete cascade,
 sim_id uuid not null references sims(id) on delete cascade,
 started_at timestamptz not null,
 ended_at timestamptz,
 source text,
 metadata jsonb not null default '{}'
);
create table if not exists telecom_operators (
 id uuid primary key default gen_random_uuid(),
 organization_id uuid not null references organizations(id) on delete cascade,
 external_id text not null,
 name text not null,
 country text,
 metadata jsonb not null default '{}',
 created_at timestamptz not null default now(),
 unique(organization_id,external_id)
);
do $$ begin alter table sims add constraint sims_operator_id_fkey foreign key (operator_id) references telecom_operators(id) on delete set null; exception when duplicate_object then null; end $$;

create table if not exists telecom_records (
 id uuid primary key default gen_random_uuid(),
 organization_id uuid not null references organizations(id) on delete cascade,
 case_id uuid references cases(id) on delete set null,
 device_id uuid references devices(id) on delete set null,
 sim_id uuid references sims(id) on delete set null,
 operator_id uuid references telecom_operators(id) on delete set null,
 record_type text not null,
 source text not null,
 observed_at timestamptz not null,
 confidence numeric(5,4),
 payload jsonb not null default '{}',
 created_at timestamptz not null default now()
);

create table if not exists locations (
 id uuid primary key default gen_random_uuid(),
 organization_id uuid not null references organizations(id) on delete cascade,
 label text,
 latitude double precision,
 longitude double precision,
 accuracy_m double precision,
 source text,
 observed_at timestamptz,
 geom geography(point,4326),
 metadata jsonb not null default '{}',
 created_at timestamptz not null default now()
);
create table if not exists device_location_observations (
 id uuid primary key default gen_random_uuid(),
 organization_id uuid not null references organizations(id) on delete cascade,
 device_id uuid references devices(id) on delete set null,
 sim_id uuid references sims(id) on delete set null,
 location_id uuid not null references locations(id) on delete cascade,
 observed_at timestamptz not null,
 source text not null,
 confidence numeric(5,4),
 metadata jsonb not null default '{}'
);

create table if not exists alerts (
 id uuid primary key default gen_random_uuid(),
 organization_id uuid not null references organizations(id) on delete cascade,
 case_id uuid references cases(id) on delete set null,
 investigation_id uuid references investigations(id) on delete set null,
 device_id uuid references devices(id) on delete set null,
 sim_id uuid references sims(id) on delete set null,
 alert_type text not null,
 priority text not null default 'medium',
 risk_score numeric(5,2),
 description text not null,
 status alert_status not null default 'new',
 created_at timestamptz not null default now(),
 updated_at timestamptz not null default now()
);
create table if not exists alert_reviews (
 id uuid primary key default gen_random_uuid(),
 organization_id uuid not null references organizations(id) on delete cascade,
 alert_id uuid not null references alerts(id) on delete cascade,
 reviewer_user_id uuid references users(id) on delete set null,
 decision alert_status not null,
 notes text,
 created_at timestamptz not null default now()
);

create table if not exists audit_events (
 id uuid primary key default gen_random_uuid(),
 organization_id uuid references organizations(id) on delete cascade,
 actor_user_id uuid references users(id) on delete set null,
 action text not null,
 resource_type text not null,
 resource_id uuid,
 occurred_at timestamptz not null default now(),
 ip_address inet,
 user_agent text,
 request_id text,
 metadata jsonb not null default '{}'
);

create table if not exists report_templates (
 id uuid primary key default gen_random_uuid(),
 organization_id uuid references organizations(id) on delete cascade,
 name text not null,
 version integer not null default 1,
 schema jsonb not null default '{}',
 created_at timestamptz not null default now()
);
create table if not exists reports (
 id uuid primary key default gen_random_uuid(),
 organization_id uuid not null references organizations(id) on delete cascade,
 case_id uuid references cases(id) on delete set null,
 investigation_id uuid references investigations(id) on delete set null,
 template_id uuid references report_templates(id) on delete set null,
 title text not null,
 status text not null default 'draft',
 generated_by uuid references users(id) on delete set null,
 storage_uri text,
 content_hash text,
 metadata jsonb not null default '{}',
 created_at timestamptz not null default now(),
 updated_at timestamptz not null default now()
);

create table if not exists subscription_plans (
 id uuid primary key default gen_random_uuid(),
 code text not null unique,
 name text not null,
 description text,
 price_minor bigint,
 currency text not null default 'USD',
 billing_interval text,
 limits jsonb not null default '{}',
 features jsonb not null default '{}',
 active boolean not null default true,
 created_at timestamptz not null default now()
);
create table if not exists subscriptions (
 id uuid primary key default gen_random_uuid(),
 organization_id uuid not null references organizations(id) on delete cascade,
 plan_id uuid not null references subscription_plans(id),
 status subscription_status not null default 'trialing',
 external_customer_id text,
 external_subscription_id text,
 current_period_start timestamptz,
 current_period_end timestamptz,
 created_at timestamptz not null default now(),
 updated_at timestamptz not null default now(),
 unique(organization_id)
);
create table if not exists license_entitlements (
 id uuid primary key default gen_random_uuid(),
 organization_id uuid not null references organizations(id) on delete cascade,
 feature_key text not null,
 enabled boolean not null default false,
 quantity bigint,
 expires_at timestamptz,
 source text,
 metadata jsonb not null default '{}',
 unique(organization_id,feature_key)
);

create table if not exists intelligence_entities (
 id uuid primary key default gen_random_uuid(),
 organization_id uuid not null references organizations(id) on delete cascade,
 entity_type text not null,
 external_id text not null,
 name text not null,
 metadata jsonb not null default '{}',
 risk_score numeric(5,2) not null default 0,
 status text not null default 'active',
 created_at timestamptz not null default now(),
 updated_at timestamptz not null default now(),
 unique(organization_id,entity_type,external_id)
);
create table if not exists entity_relationships (
 id uuid primary key default gen_random_uuid(),
 organization_id uuid not null references organizations(id) on delete cascade,
 source_entity_id uuid not null references intelligence_entities(id) on delete cascade,
 target_entity_id uuid not null references intelligence_entities(id) on delete cascade,
 relationship_type text not null,
 confidence_score numeric(5,4) not null default 1,
 metadata jsonb not null default '{}',
 created_at timestamptz not null default now(),
 unique(organization_id,source_entity_id,target_entity_id,relationship_type)
);
create table if not exists intelligence_events (
 id uuid primary key default gen_random_uuid(),
 organization_id uuid not null references organizations(id) on delete cascade,
 entity_id uuid not null references intelligence_entities(id) on delete cascade,
 event_type text not null,
 source text not null,
 payload jsonb not null default '{}',
 timestamp timestamptz not null default now(),
 severity text not null default 'info'
);
create table if not exists risk_assessments (
 id uuid primary key default gen_random_uuid(),
 organization_id uuid not null references organizations(id) on delete cascade,
 entity_id uuid not null references intelligence_entities(id) on delete cascade,
 score numeric(5,2) not null,
 level text not null,
 factors jsonb not null default '[]',
 created_at timestamptz not null default now()
);

create table if not exists anomalies (
 id uuid primary key default gen_random_uuid(),
 organization_id uuid not null references organizations(id) on delete cascade,
 entity_id uuid not null references intelligence_entities(id) on delete cascade,
 type text not null,
 severity text not null,
 description text not null,
 confidence numeric(5,4) not null,
 detected_at timestamptz not null default now()
);
create table if not exists recommendations (
 id uuid primary key default gen_random_uuid(),
 organization_id uuid not null references organizations(id) on delete cascade,
 entity_id uuid not null references intelligence_entities(id) on delete cascade,
 recommendation text not null,
 priority text not null default 'medium',
 generated_at timestamptz not null default now()
);
create table if not exists ai_model_logs (
 id uuid primary key default gen_random_uuid(),
 organization_id uuid not null references organizations(id) on delete cascade,
 model_name text not null,
 version text not null,
 input jsonb not null default '{}',
 output jsonb not null default '{}',
 created_at timestamptz not null default now()
);
create table if not exists notifications (
 id uuid primary key default gen_random_uuid(),
 organization_id uuid references organizations(id) on delete cascade,
 user_id uuid not null references users(id) on delete cascade,
 type text not null,
 title text not null,
 message text not null,
 priority text not null default 'medium',
 read boolean not null default false,
 created_at timestamptz not null default now()
);
create table if not exists system_events (
 id uuid primary key default gen_random_uuid(),
 organization_id uuid references organizations(id) on delete cascade,
 event_type text not null,
 source text not null,
 payload jsonb not null default '{}',
 severity text not null default 'info',
 created_at timestamptz not null default now()
);
create table if not exists user_presence (
 id uuid primary key default gen_random_uuid(),
 organization_id uuid references organizations(id) on delete cascade,
 user_id uuid not null references users(id) on delete cascade,
 socket_id text not null,
 status text not null default 'online',
 last_seen timestamptz not null default now(),
 device_info text,
 created_at timestamptz not null default now(),
 unique(socket_id)
);

create index if not exists idx_cases_org_status on cases(organization_id,status);
create index if not exists idx_evidence_org_case on evidence(organization_id,case_id,created_at desc);
create index if not exists idx_evidence_versions_org on evidence_versions(organization_id,evidence_id,version_no desc);
create index if not exists idx_custody_org_evidence on evidence_custody_events(organization_id,evidence_id,occurred_at desc);
create index if not exists idx_devices_org_imei on devices(organization_id,imei);
create index if not exists idx_sims_org_iccid on sims(organization_id,iccid);
create index if not exists idx_telecom_org_observed on telecom_records(organization_id,observed_at desc);
create index if not exists idx_telecom_org_device_time on telecom_records(organization_id,device_id,observed_at desc);
create index if not exists idx_telecom_org_sim_time on telecom_records(organization_id,sim_id,observed_at desc);
create index if not exists idx_locations_org_time on locations(organization_id,observed_at desc);
create index if not exists idx_locations_geom on locations using gist(geom);
create index if not exists idx_alerts_org_status on alerts(organization_id,status,created_at desc);
create index if not exists idx_audit_org_time on audit_events(organization_id,occurred_at desc);
create index if not exists idx_entity_org_type_external on intelligence_entities(organization_id,entity_type,external_id);
create index if not exists idx_events_org_entity_time on intelligence_events(organization_id,entity_id,timestamp desc);
create index if not exists idx_relationship_org_source on entity_relationships(organization_id,source_entity_id);
create index if not exists idx_relationship_org_target on entity_relationships(organization_id,target_entity_id);
create index if not exists idx_anomalies_org_entity_time on anomalies(organization_id,entity_id,detected_at desc);
create index if not exists idx_recommendations_org_time on recommendations(organization_id,generated_at desc);
create index if not exists idx_ai_model_logs_org_time on ai_model_logs(organization_id,created_at desc);
create index if not exists idx_notifications_org_user_read on notifications(organization_id,user_id,read,created_at desc);
create index if not exists idx_system_events_org_time on system_events(organization_id,created_at desc);
create index if not exists idx_presence_org_user on user_presence(organization_id,user_id,last_seen desc);

create or replace function set_updated_at() returns trigger language plpgsql as $$ begin new.updated_at=now(); return new; end $$;

do $$ declare t text; begin
 for t in select unnest(array['organizations','users','cases','investigations','evidence','devices','sims','alerts','reports','subscriptions','intelligence_entities']) loop
   execute format('drop trigger if exists trg_%s_updated_at on %I',t,t);
   execute format('create trigger trg_%s_updated_at before update on %I for each row execute function set_updated_at()',t,t);
 end loop;
end $$;

-- Tenant isolation. Backend service-role connections may bypass RLS when appropriate;
-- browser/client access is constrained by the authenticated user's membership.
create or replace function public.is_org_member(target_org uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select exists (
    select 1 from organization_memberships om
    where om.organization_id = target_org
      and om.user_id = auth.uid()
      and om.status = 'active'
  );
$$;

alter table organization_memberships enable row level security;
create policy memberships_self_or_org on organization_memberships
  using (user_id = auth.uid() or public.is_org_member(organization_id))
  with check (user_id = auth.uid() or public.is_org_member(organization_id));

do $$ declare t text; begin
 for t in select unnest(array[
   'roles','cases','investigations','evidence','evidence_versions','evidence_custody_events',
   'devices','sims','device_sim_assignments','telecom_operators','telecom_records','locations',
   'device_location_observations','alerts','alert_reviews','audit_events','reports','subscriptions',
   'license_entitlements','intelligence_entities','entity_relationships','intelligence_events','risk_assessments','anomalies','recommendations','ai_model_logs','notifications','system_events','user_presence'
 ]) loop
   execute format('alter table %I enable row level security',t);
   execute format('drop policy if exists org_isolation on %I',t);
   execute format('create policy org_isolation on %I using (public.is_org_member(organization_id)) with check (public.is_org_member(organization_id))',t);
 end loop;
end $$;
