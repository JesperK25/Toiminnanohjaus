-- Kotiohjaus · 04 row level security and privileges
-- S = supervisor of the same organisation, E = employee.
-- Rules:
--   * RLS is enabled on every table in `public`, and every table has at least one explicit policy.
--   * Where no direct access is allowed at all, that policy is a RESTRICTIVE `using (false)` deny.
--   * `anon` has no privileges. `authenticated` gets only what the policy table below needs.
--   * Sensitive reads (client_details, documentation) have no direct SELECT path; they go through
--     RPCs that write the access log.

-- Start from zero, whatever the platform defaults were.
revoke all on all tables in schema public from anon, authenticated;
revoke all on all sequences in schema public from anon, authenticated;
revoke all on all functions in schema public from public, anon, authenticated;
grant usage on schema public to authenticated, service_role;
grant all on all tables in schema public to service_role;
grant all on all sequences in schema public to service_role;

alter table public.organizations enable row level security;
alter table public.teams enable row level security;
alter table public.staff enable row level security;
alter table public.qualifications enable row level security;
alter table public.staff_qualifications enable row level security;
alter table public.shifts enable row level security;
alter table public.clients enable row level security;
alter table public.client_details enable row level security;
alter table public.client_visit_plans enable row level security;
alter table public.visits enable row level security;
alter table public.list_publications enable row level security;
alter table public.documentation enable row level security;
alter table public.incidents enable row level security;
alter table public.announcements enable row level security;
alter table public.access_log enable row level security;
alter table public.push_tokens enable row level security;
alter table public.notification_log enable row level security;

-- organizations ------------------------------------------------------------
grant select on public.organizations to authenticated;
create policy organizations_select on public.organizations
  for select to authenticated
  using (id = (select private.current_org_id()));

-- teams --------------------------------------------------------------------
grant select, insert, update on public.teams to authenticated;
create policy teams_select on public.teams
  for select to authenticated
  using (org_id = (select private.current_org_id()));
create policy teams_insert on public.teams
  for insert to authenticated
  with check (org_id = (select private.current_org_id()) and (select private.is_supervisor()));
create policy teams_update on public.teams
  for update to authenticated
  using (org_id = (select private.current_org_id()) and (select private.is_supervisor()))
  with check (org_id = (select private.current_org_id()) and (select private.is_supervisor()));

-- staff --------------------------------------------------------------------
-- Rows are created by the seed (later: an admin function). org_id and user_id are not updatable.
grant select on public.staff to authenticated;
grant update (team_id, role, full_name, title, is_active) on public.staff to authenticated;
create policy staff_select on public.staff
  for select to authenticated
  using (
    org_id = (select private.current_org_id())
    and ((select private.is_supervisor()) or user_id = (select auth.uid()))
  );
-- A supervisor cannot demote or deactivate themself.
create policy staff_update on public.staff
  for update to authenticated
  using (org_id = (select private.current_org_id()) and (select private.is_supervisor()))
  with check (
    org_id = (select private.current_org_id())
    and (select private.is_supervisor())
    and (user_id <> (select auth.uid()) or (role = 'supervisor' and is_active))
  );

-- qualifications -----------------------------------------------------------
grant select, insert, update, delete on public.qualifications to authenticated;
create policy qualifications_select on public.qualifications
  for select to authenticated
  using (org_id = (select private.current_org_id()));
create policy qualifications_insert on public.qualifications
  for insert to authenticated
  with check (org_id = (select private.current_org_id()) and (select private.is_supervisor()));
create policy qualifications_update on public.qualifications
  for update to authenticated
  using (org_id = (select private.current_org_id()) and (select private.is_supervisor()))
  with check (org_id = (select private.current_org_id()) and (select private.is_supervisor()));
create policy qualifications_delete on public.qualifications
  for delete to authenticated
  using (org_id = (select private.current_org_id()) and (select private.is_supervisor()));

-- staff_qualifications -----------------------------------------------------
grant select, insert, delete on public.staff_qualifications to authenticated;
create policy staff_qualifications_select on public.staff_qualifications
  for select to authenticated
  using (
    org_id = (select private.current_org_id())
    and ((select private.is_supervisor()) or user_id = (select auth.uid()))
  );
create policy staff_qualifications_insert on public.staff_qualifications
  for insert to authenticated
  with check (org_id = (select private.current_org_id()) and (select private.is_supervisor()));
create policy staff_qualifications_delete on public.staff_qualifications
  for delete to authenticated
  using (org_id = (select private.current_org_id()) and (select private.is_supervisor()));

-- shifts -------------------------------------------------------------------
grant select, delete on public.shifts to authenticated;
grant insert (org_id, user_id, starts_at, ends_at) on public.shifts to authenticated;
grant update (starts_at, ends_at) on public.shifts to authenticated;
create policy shifts_select on public.shifts
  for select to authenticated
  using (
    org_id = (select private.current_org_id())
    and ((select private.is_supervisor()) or user_id = (select auth.uid()))
  );
create policy shifts_insert on public.shifts
  for insert to authenticated
  with check (org_id = (select private.current_org_id()) and (select private.is_supervisor()));
create policy shifts_update on public.shifts
  for update to authenticated
  using (org_id = (select private.current_org_id()) and (select private.is_supervisor()))
  with check (org_id = (select private.current_org_id()) and (select private.is_supervisor()));
create policy shifts_delete on public.shifts
  for delete to authenticated
  using (org_id = (select private.current_org_id()) and (select private.is_supervisor()));

-- clients ------------------------------------------------------------------
-- E sees a client only on the day of a published visit that is assigned to them.
-- Clients are never deleted; they are deactivated.
grant select on public.clients to authenticated;
grant insert (org_id, team_id, full_name, street_address, postal_code, city, is_active)
  on public.clients to authenticated;
grant update (team_id, full_name, street_address, postal_code, city, is_active)
  on public.clients to authenticated;
create policy clients_select on public.clients
  for select to authenticated
  using (
    org_id = (select private.current_org_id())
    and ((select private.is_supervisor()) or private.has_published_visit_today(id))
  );
create policy clients_insert on public.clients
  for insert to authenticated
  with check (org_id = (select private.current_org_id()) and (select private.is_supervisor()));
create policy clients_update on public.clients
  for update to authenticated
  using (org_id = (select private.current_org_id()) and (select private.is_supervisor()))
  with check (org_id = (select private.current_org_id()) and (select private.is_supervisor()));

-- client_details: no direct access at all -----------------------------------
create policy client_details_deny_all on public.client_details
  as restrictive for all to public
  using (false) with check (false);

-- client_visit_plans -------------------------------------------------------
grant select, delete on public.client_visit_plans to authenticated;
grant insert (org_id, client_id, weekdays, window_start, window_end, duration_min,
              required_qualification_id, default_instructions, tasks, valid_from, valid_to, is_active)
  on public.client_visit_plans to authenticated;
grant update (weekdays, window_start, window_end, duration_min, required_qualification_id,
              default_instructions, tasks, valid_from, valid_to, is_active)
  on public.client_visit_plans to authenticated;
create policy client_visit_plans_select on public.client_visit_plans
  for select to authenticated
  using (org_id = (select private.current_org_id()) and (select private.is_supervisor()));
create policy client_visit_plans_insert on public.client_visit_plans
  for insert to authenticated
  with check (org_id = (select private.current_org_id()) and (select private.is_supervisor()));
create policy client_visit_plans_update on public.client_visit_plans
  for update to authenticated
  using (org_id = (select private.current_org_id()) and (select private.is_supervisor()))
  with check (org_id = (select private.current_org_id()) and (select private.is_supervisor()));
create policy client_visit_plans_delete on public.client_visit_plans
  for delete to authenticated
  using (org_id = (select private.current_org_id()) and (select private.is_supervisor()));

-- visits -------------------------------------------------------------------
-- Column grants: assigned_to, sort_order, status, started_at, ended_at and version change only
-- through SECURITY DEFINER RPCs. Visits are never deleted; they are cancelled.
grant select on public.visits to authenticated;
grant insert (org_id, team_id, client_id, visit_date, window_start, window_end, duration_min,
              required_qualification_id, instructions, tasks)
  on public.visits to authenticated;
grant update (instructions, tasks, window_start, window_end, duration_min, required_qualification_id)
  on public.visits to authenticated;
create policy visits_select on public.visits
  for select to authenticated
  using (
    org_id = (select private.current_org_id())
    and (
      (select private.is_supervisor())
      or (assigned_to = (select auth.uid()) and private.is_published(team_id, visit_date))
    )
  );
create policy visits_insert on public.visits
  for insert to authenticated
  with check (org_id = (select private.current_org_id()) and (select private.is_supervisor()));
create policy visits_update on public.visits
  for update to authenticated
  using (org_id = (select private.current_org_id()) and (select private.is_supervisor()))
  with check (org_id = (select private.current_org_id()) and (select private.is_supervisor()));

-- list_publications: written only by publish_list() -------------------------
grant select on public.list_publications to authenticated;
create policy list_publications_select on public.list_publications
  for select to authenticated
  using (org_id = (select private.current_org_id()));

-- documentation: no direct access at all ------------------------------------
create policy documentation_deny_all on public.documentation
  as restrictive for all to public
  using (false) with check (false);

-- incidents: created only by report_incident() ------------------------------
grant select on public.incidents to authenticated;
grant update (resolved_at, resolved_by) on public.incidents to authenticated;
create policy incidents_select on public.incidents
  for select to authenticated
  using (
    org_id = (select private.current_org_id())
    and ((select private.is_supervisor()) or reported_by = (select auth.uid()))
  );
create policy incidents_update on public.incidents
  for update to authenticated
  using (org_id = (select private.current_org_id()) and (select private.is_supervisor()))
  with check (
    org_id = (select private.current_org_id())
    and (select private.is_supervisor())
    and (resolved_by is null or resolved_by = (select auth.uid()))
  );

-- announcements ------------------------------------------------------------
grant select on public.announcements to authenticated;
grant insert (org_id, team_id, created_by, body) on public.announcements to authenticated;
create policy announcements_select on public.announcements
  for select to authenticated
  using (
    org_id = (select private.current_org_id())
    and (
      (select private.is_supervisor())
      or team_id is null
      or team_id = (select private.current_team_id())
    )
  );
create policy announcements_insert on public.announcements
  for insert to authenticated
  with check (
    org_id = (select private.current_org_id())
    and (select private.is_supervisor())
    and created_by = (select auth.uid())
  );

-- access_log: written only by the logging RPCs ------------------------------
grant select on public.access_log to authenticated;
create policy access_log_select on public.access_log
  for select to authenticated
  using (org_id = (select private.current_org_id()) and (select private.is_supervisor()));

-- push_tokens: written by register_push_token() -----------------------------
grant select, delete on public.push_tokens to authenticated;
create policy push_tokens_select on public.push_tokens
  for select to authenticated
  using (user_id = (select auth.uid()));
create policy push_tokens_delete on public.push_tokens
  for delete to authenticated
  using (user_id = (select auth.uid()));

-- notification_log: written by Edge Functions with the secret key -----------
grant select on public.notification_log to authenticated;
create policy notification_log_select on public.notification_log
  for select to authenticated
  using (user_id = (select auth.uid()));
