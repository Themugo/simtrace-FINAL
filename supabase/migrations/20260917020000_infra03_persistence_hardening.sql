-- INFRA-03: persistence boundary hardening.
-- This migration strengthens client-side tenant isolation and adds indexes needed
-- by the canonical repository layer. Backend service-role connections may bypass RLS.

-- Organizations are visible only to authenticated members.
alter table organizations enable row level security;
drop policy if exists org_members_can_read on organizations;
create policy org_members_can_read on organizations
  for select using (public.is_org_member(id));

-- A user may read their own profile or a profile belonging to a shared organization.
alter table users enable row level security;
drop policy if exists user_self_or_shared_org on users;
create policy user_self_or_shared_org on users
  for select using (
    id = auth.uid()
    or exists (
      select 1
      from organization_memberships om
      where om.user_id = users.id
        and public.is_org_member(om.organization_id)
        and om.status = 'active'
    )
  );

-- Permissions and subscription plans are global catalog data.
alter table permissions enable row level security;
drop policy if exists authenticated_permissions_read on permissions;
create policy authenticated_permissions_read on permissions
  for select using (auth.uid() is not null);

alter table subscription_plans enable row level security;
drop policy if exists authenticated_plans_read on subscription_plans;
create policy authenticated_plans_read on subscription_plans
  for select using (auth.uid() is not null);

-- Role-permission links are tenant-scoped through the owning role.
alter table role_permissions enable row level security;
drop policy if exists role_permissions_org_isolation on role_permissions;
create policy role_permissions_org_isolation on role_permissions
  using (
    exists (
      select 1 from roles r
      where r.id = role_permissions.role_id
        and public.is_org_member(r.organization_id)
    )
  )
  with check (
    exists (
      select 1 from roles r
      where r.id = role_permissions.role_id
        and public.is_org_member(r.organization_id)
    )
  );

-- Additional indexes for common repository access paths.
create index if not exists idx_memberships_user_status_org
  on organization_memberships(user_id,status,organization_id);
create index if not exists idx_case_members_org_case_user
  on case_members(organization_id,case_id,user_id);
create index if not exists idx_investigations_org_case
  on investigations(organization_id,case_id,created_at desc);
create index if not exists idx_device_sim_assignments_org_device
  on device_sim_assignments(organization_id,device_id,assigned_at desc);
create index if not exists idx_device_sim_assignments_org_sim
  on device_sim_assignments(organization_id,sim_id,assigned_at desc);
create index if not exists idx_alert_reviews_org_alert_time
  on alert_reviews(organization_id,alert_id,reviewed_at desc);
create index if not exists idx_report_templates_org_active
  on report_templates(organization_id,active,name);
create index if not exists idx_license_entitlements_org_expiry
  on license_entitlements(organization_id,expires_at);

