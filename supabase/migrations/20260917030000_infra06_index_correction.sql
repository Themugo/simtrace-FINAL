-- INFRA-06 corrective migration.
-- INFRA-03 declared two index definitions against non-existent timestamp columns.
-- Do not edit the already-applied INFRA-03 migration; correct it forward-only here.
drop index if exists idx_device_sim_assignments_org_device;
drop index if exists idx_device_sim_assignments_org_sim;
drop index if exists idx_alert_reviews_org_alert_time;

create index if not exists idx_device_sim_assignments_org_device
  on device_sim_assignments(organization_id,device_id,started_at desc);
create index if not exists idx_device_sim_assignments_org_sim
  on device_sim_assignments(organization_id,sim_id,started_at desc);
create index if not exists idx_alert_reviews_org_alert_time
  on alert_reviews(organization_id,alert_id,created_at desc);
