-- U-03 Central Intelligence Core
-- Extends the canonical PostgreSQL intelligence foundation with explicit
-- provenance, truth-state, temporal validity and evidence/reference links.

create table if not exists intelligence_provenance (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references organizations(id) on delete cascade,
  source_type text not null,
  source_id text,
  source_uri text,
  collection_method text not null,
  collected_at timestamptz,
  actor_user_id uuid references users(id) on delete set null,
  trust_level numeric(5,4) not null default 1 check (trust_level >= 0 and trust_level <= 1),
  metadata jsonb not null default '{}',
  created_at timestamptz not null default now()
);

alter table intelligence_entities
  add column if not exists truth_state text not null default 'OBSERVED',
  add column if not exists confidence_score numeric(5,4) not null default 1,
  add column if not exists valid_from timestamptz,
  add column if not exists valid_to timestamptz,
  add column if not exists provenance_id uuid references intelligence_provenance(id) on delete set null;

alter table entity_relationships
  add column if not exists truth_state text not null default 'DERIVED',
  add column if not exists valid_from timestamptz,
  add column if not exists valid_to timestamptz,
  add column if not exists provenance_id uuid references intelligence_provenance(id) on delete set null;

alter table intelligence_events
  add column if not exists truth_state text not null default 'OBSERVED',
  add column if not exists confidence_score numeric(5,4) not null default 1,
  add column if not exists valid_from timestamptz,
  add column if not exists valid_to timestamptz,
  add column if not exists provenance_id uuid references intelligence_provenance(id) on delete set null;

alter table risk_assessments
  add column if not exists truth_state text not null default 'DERIVED',
  add column if not exists confidence_score numeric(5,4) not null default 1,
  add column if not exists provenance_id uuid references intelligence_provenance(id) on delete set null;

create table if not exists intelligence_references (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references organizations(id) on delete cascade,
  entity_id uuid references intelligence_entities(id) on delete cascade,
  event_id uuid references intelligence_events(id) on delete cascade,
  relationship_id uuid references entity_relationships(id) on delete cascade,
  reference_type text not null,
  reference_id uuid,
  reference_uri text,
  label text,
  metadata jsonb not null default '{}',
  created_at timestamptz not null default now(),
  check (num_nonnulls(entity_id,event_id,relationship_id) = 1),
  check (reference_id is not null or reference_uri is not null)
);

create index if not exists idx_intelligence_provenance_org on intelligence_provenance(organization_id, created_at desc);
create index if not exists idx_intelligence_entities_truth on intelligence_entities(organization_id, truth_state, confidence_score desc);
create index if not exists idx_intelligence_entities_validity on intelligence_entities(organization_id, valid_from, valid_to);
create index if not exists idx_entity_relationships_truth on entity_relationships(organization_id, truth_state, confidence_score desc);
create index if not exists idx_intelligence_events_truth on intelligence_events(organization_id, truth_state, timestamp desc);
create index if not exists idx_intelligence_references_entity on intelligence_references(organization_id, entity_id, created_at desc);
create index if not exists idx_intelligence_references_event on intelligence_references(organization_id, event_id, created_at desc);

alter table intelligence_provenance enable row level security;
create policy org_isolation on intelligence_provenance
  using (public.is_org_member(organization_id))
  with check (public.is_org_member(organization_id));
alter table intelligence_references enable row level security;
create policy org_isolation on intelligence_references
  using (public.is_org_member(organization_id))
  with check (public.is_org_member(organization_id));

alter table intelligence_entities drop constraint if exists intelligence_entities_confidence_score_check;
alter table intelligence_entities add constraint intelligence_entities_confidence_score_check check (confidence_score >= 0 and confidence_score <= 1);
alter table entity_relationships drop constraint if exists entity_relationships_confidence_score_check;
alter table entity_relationships add constraint entity_relationships_confidence_score_check check (confidence_score >= 0 and confidence_score <= 1);
alter table intelligence_events drop constraint if exists intelligence_events_confidence_score_check;
alter table intelligence_events add constraint intelligence_events_confidence_score_check check (confidence_score >= 0 and confidence_score <= 1);
alter table risk_assessments drop constraint if exists risk_assessments_confidence_score_check;
alter table risk_assessments add constraint risk_assessments_confidence_score_check check (confidence_score >= 0 and confidence_score <= 1);

do $$ begin
  alter table intelligence_entities add constraint intelligence_entities_truth_state_check check (truth_state in ('OBSERVED','REPORTED','VERIFIED','DERIVED','INFERRED','DISPUTED','EXPIRED'));
exception when duplicate_object then null; end $$;
do $$ begin
  alter table entity_relationships add constraint entity_relationships_truth_state_check check (truth_state in ('OBSERVED','REPORTED','VERIFIED','DERIVED','INFERRED','DISPUTED','EXPIRED'));
exception when duplicate_object then null; end $$;
do $$ begin
  alter table intelligence_events add constraint intelligence_events_truth_state_check check (truth_state in ('OBSERVED','REPORTED','VERIFIED','DERIVED','INFERRED','DISPUTED','EXPIRED'));
exception when duplicate_object then null; end $$;
do $$ begin
  alter table risk_assessments add constraint risk_assessments_truth_state_check check (truth_state in ('OBSERVED','REPORTED','VERIFIED','DERIVED','INFERRED','DISPUTED','EXPIRED'));
exception when duplicate_object then null; end $$;
