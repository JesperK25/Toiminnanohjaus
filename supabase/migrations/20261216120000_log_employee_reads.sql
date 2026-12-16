-- Kotiohjaus · 08 every employee read of client data is logged
--
-- Before this migration the employee app read its own visits, and the client's name and
-- address, straight from the `visits` and `clients` tables. Those reads left nothing in the
-- access log, although the log is meant to show every time someone looks at a client.
--
-- From now on:
--
--   * Employees read visits and clients only through functions that write the log, on
--     every call (a refresh of the same list is logged again):
--
--       get_my_day(date)          own day list, today or tomorrow    'view_visit_list', a row per visit
--       get_my_visit(id)          one own visit, yesterday..tomorrow  'view_visit'
--       get_team_visits()         colleagues' visits today            'view_team_list', a row per visit
--       get_client_for_visit(id)  unchanged                           'view_client', 'view_documentation'
--
--   * The SELECT policies on `visits` and `clients` are for supervisors only. Supervisors
--     keep reading the board directly; their sensitive reads were already logged.
--
--   * Need-to-know is widened by one day on purpose, and only forwards. Tomorrow's
--     published list shows the client's name and address and the visit instructions, so
--     the employee can prepare. Phone, access instructions, important notes and
--     documentation still unlock on the day of the visit, through get_client_for_visit().
--     Once the day is over the client is no longer shown, as before this migration.

-- ---------------------------------------------------------------------------
-- New actions in the access log
-- ---------------------------------------------------------------------------
alter table public.access_log drop constraint access_log_action_check;
alter table public.access_log add constraint access_log_action_check
  check (action in (
    'view_client',
    'view_documentation',
    'view_visit_list',
    'view_visit',
    'view_team_list'
  ));

-- ---------------------------------------------------------------------------
-- The tables are closed to employees
-- ---------------------------------------------------------------------------
drop policy visits_select on public.visits;
create policy visits_select on public.visits
  for select to authenticated
  using (org_id = (select private.current_org_id()) and (select private.is_supervisor()));

drop policy clients_select on public.clients;
create policy clients_select on public.clients
  for select to authenticated
  using (org_id = (select private.current_org_id()) and (select private.is_supervisor()));

-- ---------------------------------------------------------------------------
-- get_my_day: the employee's own list for today or tomorrow
-- ---------------------------------------------------------------------------
-- Returns { visits: [visit rows], clients: [{id, full_name, street_address, postal_code,
-- city}], published: boolean }. Visits come in the supervisor's order. A cancelled visit
-- stays on the list so the change is visible, but it reveals no client.
create function public.get_my_day(p_date date)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  me public.staff := private.caller();
  v_visits jsonb;
  v_clients jsonb;
  v_published boolean;
begin
  if me.role <> 'employee' then
    raise exception 'the day list is for employees' using errcode = 'KO403';
  end if;
  if p_date is null or p_date not in (private.today(), private.today() + 1) then
    raise exception 'the day list is available for today and tomorrow' using errcode = 'KO422';
  end if;

  select coalesce(jsonb_agg(to_jsonb(v) order by v.sort_order, v.window_start), '[]'::jsonb)
    into v_visits
    from public.visits v
   where v.org_id = me.org_id
     and v.assigned_to = me.user_id
     and v.visit_date = p_date
     and private.is_published(v.team_id, v.visit_date);

  select coalesce(
           jsonb_agg(
             jsonb_build_object(
               'id', c.id,
               'full_name', c.full_name,
               'street_address', c.street_address,
               'postal_code', c.postal_code,
               'city', c.city)
             order by c.full_name),
           '[]'::jsonb)
    into v_clients
    from public.clients c
   where c.org_id = me.org_id
     and exists (
       select 1
         from public.visits v
        where v.client_id = c.id
          and v.org_id = me.org_id
          and v.assigned_to = me.user_id
          and v.visit_date = p_date
          and v.status <> 'cancelled'
          and private.is_published(v.team_id, v.visit_date));

  -- A row per visit on the list: the visit row carries the instructions and tasks.
  insert into public.access_log (org_id, user_id, client_id, visit_id, action)
  select me.org_id, me.user_id, v.client_id, v.id, 'view_visit_list'
    from public.visits v
   where v.org_id = me.org_id
     and v.assigned_to = me.user_id
     and v.visit_date = p_date
     and private.is_published(v.team_id, v.visit_date);

  -- With no visit of their own the employee still needs to tell "nothing for you" from
  -- "not published yet". Only the employee's own team counts: another team's list being
  -- published says nothing about theirs.
  select jsonb_array_length(v_visits) > 0
         or exists (
           select 1
             from public.list_publications p
            where p.org_id = me.org_id
              and p.team_id = me.team_id
              and p.visit_date = p_date)
    into v_published;

  return jsonb_build_object('visits', v_visits, 'clients', v_clients, 'published', v_published);
end;
$$;

-- ---------------------------------------------------------------------------
-- get_my_visit: one of the employee's own visits, from yesterday to tomorrow
-- ---------------------------------------------------------------------------
-- Returns { visit: visit row, client: {id, full_name, street_address, postal_code, city}
-- or null }.
--
-- Yesterday is included because documentation for yesterday's visit is still accepted
-- (a note written offline just before midnight), and the documentation screen shows the
-- visit it belongs to. That screen needs the visit, not the client: for yesterday's visit
-- `client` is null, like for a cancelled one. The client is shown today and tomorrow only.
create function public.get_my_visit(p_visit_id uuid)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  me public.staff := private.caller();
  v public.visits;
begin
  select * into v from public.visits where id = p_visit_id and org_id = me.org_id;
  if not found
     or me.role <> 'employee'
     or v.assigned_to is distinct from me.user_id
     or v.visit_date not between private.today() - 1 and private.today() + 1
     or not private.is_published(v.team_id, v.visit_date) then
    raise exception 'the visit is available only on your own published list, from yesterday to tomorrow'
      using errcode = 'KO403';
  end if;

  insert into public.access_log (org_id, user_id, client_id, visit_id, action)
  values (me.org_id, me.user_id, v.client_id, v.id, 'view_visit');

  return jsonb_build_object(
    'visit', to_jsonb(v),
    'client', case
      when v.status = 'cancelled' or v.visit_date < private.today() then null
      else (
        select jsonb_build_object(
                 'id', c.id,
                 'full_name', c.full_name,
                 'street_address', c.street_address,
                 'postal_code', c.postal_code,
                 'city', c.city)
          from public.clients c
         where c.id = v.client_id
           and c.org_id = v.org_id)
    end);
end;
$$;

-- ---------------------------------------------------------------------------
-- get_team_visits: unchanged output, now logged (it shows the client's name)
-- ---------------------------------------------------------------------------
-- Volatile instead of stable, because it now writes the log.
create or replace function public.get_team_visits()
returns table (
  visit_id uuid,
  assignee_id uuid,
  assignee_name text,
  client_name text,
  window_start timestamptz,
  window_end timestamptz,
  duration_min integer,
  status public.visit_status,
  sort_order integer
)
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  me public.staff := private.caller();
begin
  if me.role <> 'employee' then
    raise exception 'the team list is for employees' using errcode = 'KO403';
  end if;

  insert into public.access_log (org_id, user_id, client_id, visit_id, action)
  select me.org_id, me.user_id, v.client_id, v.id, 'view_team_list'
    from public.visits v
   where v.org_id = me.org_id
     and v.team_id = me.team_id
     and v.visit_date = private.today()
     and v.assigned_to is not null
     and v.assigned_to <> me.user_id
     and v.status <> 'cancelled'
     and private.is_published(v.team_id, v.visit_date);

  -- Every column is qualified: the output names above are also visible in here.
  return query
    select v.id,
           v.assigned_to,
           s.full_name,
           c.full_name,
           v.window_start,
           v.window_end,
           v.duration_min,
           v.status,
           v.sort_order
      from public.visits v
      join public.staff s on s.user_id = v.assigned_to
      join public.clients c on c.id = v.client_id
     where v.org_id = me.org_id
       and v.team_id = me.team_id
       and v.visit_date = private.today()
       and v.assigned_to is not null
       and v.assigned_to <> me.user_id
       and v.status <> 'cancelled'
       and private.is_published(v.team_id, v.visit_date)
     order by s.full_name, v.assigned_to, v.sort_order, v.window_start;
end;
$$;

-- ---------------------------------------------------------------------------
-- Grants
-- ---------------------------------------------------------------------------
revoke all on function public.get_my_day(date) from public, anon;
grant execute on function public.get_my_day(date) to authenticated, service_role;

revoke all on function public.get_my_visit(uuid) from public, anon;
grant execute on function public.get_my_visit(uuid) to authenticated, service_role;

revoke all on function public.get_team_visits() from public, anon;
grant execute on function public.get_team_visits() to authenticated, service_role;
