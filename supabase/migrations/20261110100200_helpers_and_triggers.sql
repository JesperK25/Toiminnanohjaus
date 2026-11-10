-- Kotiohjaus · 03 helper functions and integrity triggers
-- Helpers are SECURITY DEFINER with an empty search_path. Policies call them as
-- `(select private.fn())` so Postgres evaluates them once per statement.

-- "Today" always means the Helsinki calendar day.
create function private.today()
returns date
language sql
stable
set search_path = ''
as $$
  select (now() at time zone 'Europe/Helsinki')::date;
$$;

-- The next four return null/false when the caller has no staff row or is deactivated,
-- which means every policy that uses them denies access.
create function private.current_org_id()
returns uuid
language sql
stable
security definer
set search_path = ''
as $$
  select s.org_id from public.staff s where s.user_id = (select auth.uid()) and s.is_active;
$$;

create function private.current_staff_role()
returns public.staff_role
language sql
stable
security definer
set search_path = ''
as $$
  select s.role from public.staff s where s.user_id = (select auth.uid()) and s.is_active;
$$;

create function private.is_supervisor()
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select coalesce(
    (select s.role = 'supervisor' from public.staff s
      where s.user_id = (select auth.uid()) and s.is_active),
    false);
$$;

create function private.current_team_id()
returns uuid
language sql
stable
security definer
set search_path = ''
as $$
  select s.team_id from public.staff s where s.user_id = (select auth.uid()) and s.is_active;
$$;

create function private.is_published(p_team_id uuid, p_date date)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1 from public.list_publications p
     where p.team_id = p_team_id and p.visit_date = p_date);
$$;

-- Need-to-know: the caller has a non-cancelled visit to this client today, on a published list.
create function private.has_published_visit_today(p_client_id uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1
      from public.visits v
      join public.list_publications p on p.team_id = v.team_id and p.visit_date = v.visit_date
      join public.staff s on s.user_id = v.assigned_to and s.org_id = v.org_id and s.is_active
     where v.client_id = p_client_id
       and v.assigned_to = (select auth.uid())
       and v.visit_date = private.today()
       and v.status <> 'cancelled');
$$;

-- The caller's staff row, or KO401 when there is none. Used at the top of every RPC.
create function private.caller()
returns public.staff
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  s public.staff;
begin
  select * into s from public.staff where user_id = (select auth.uid()) and is_active;
  if not found then
    raise exception 'not an active staff member' using errcode = 'KO401';
  end if;
  return s;
end;
$$;

-- ---------------------------------------------------------------------------
-- Immutability: documentation and access_log are append-only for every role,
-- including service_role and postgres.
-- ---------------------------------------------------------------------------
create function private.raise_immutable()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  raise exception '% is append-only: % is not allowed', tg_table_name, tg_op
    using errcode = 'KO405';
end;
$$;

create trigger documentation_immutable
  before update or delete on public.documentation
  for each row execute function private.raise_immutable();
create trigger documentation_no_truncate
  before truncate on public.documentation
  for each statement execute function private.raise_immutable();

create trigger access_log_immutable
  before update or delete on public.access_log
  for each row execute function private.raise_immutable();
create trigger access_log_no_truncate
  before truncate on public.access_log
  for each statement execute function private.raise_immutable();

-- ---------------------------------------------------------------------------
-- visits.version is bumped only when a MEANINGFUL column changes. Renumbering
-- sort_order does not bump it; otherwise every drag would invalidate the whole
-- column for a concurrent editor.
-- ---------------------------------------------------------------------------
create function private.visits_before_update()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if (new.assigned_to, new.window_start, new.window_end, new.duration_min, new.instructions,
      new.tasks, new.status, new.required_qualification_id, new.cancel_reason)
     is distinct from
     (old.assigned_to, old.window_start, old.window_end, old.duration_min, old.instructions,
      old.tasks, old.status, old.required_qualification_id, old.cancel_reason) then
    new.version := old.version + 1;
  else
    new.version := old.version;
  end if;
  new.updated_at := now();
  new.id := old.id;
  new.org_id := old.org_id;
  new.created_at := old.created_at;
  return new;
end;
$$;

create trigger visits_before_update
  before update on public.visits
  for each row execute function private.visits_before_update();

-- ---------------------------------------------------------------------------
-- Board ordering. Renumbers one column (one assignee, or the unassigned column)
-- of a team's day to 0..n-1. When p_moved_id is given, that visit is placed at
-- p_target_index among the others.
-- ---------------------------------------------------------------------------
create function private.renumber_column(
  p_team_id uuid,
  p_date date,
  p_assignee uuid,
  p_moved_id uuid,
  p_target_index integer
)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_cnt integer;
  v_idx integer;
begin
  if p_assignee is null then
    -- The unassigned column is always ordered by time window; the index is ignored.
    update public.visits t
       set sort_order = o.pos
      from (select x.id,
                   (row_number() over (order by x.window_start, x.window_end, x.id) - 1)::integer as pos
              from public.visits x
             where x.team_id = p_team_id and x.visit_date = p_date and x.assigned_to is null) o
     where t.id = o.id and t.sort_order <> o.pos;
    return;
  end if;

  select count(*) into v_cnt
    from public.visits x
   where x.team_id = p_team_id and x.visit_date = p_date and x.assigned_to = p_assignee
     and (p_moved_id is null or x.id <> p_moved_id);
  v_idx := least(greatest(coalesce(p_target_index, v_cnt), 0), v_cnt);

  with others as (
    select x.id,
           (row_number() over (order by x.sort_order, x.window_start, x.id) - 1)::integer as pos
      from public.visits x
     where x.team_id = p_team_id and x.visit_date = p_date and x.assigned_to = p_assignee
       and (p_moved_id is null or x.id <> p_moved_id)
  ),
  merged as (
    select o.id,
           case when p_moved_id is not null and o.pos >= v_idx then o.pos + 1 else o.pos end as pos
      from others o
    union all
    select p_moved_id, v_idx where p_moved_id is not null
  )
  update public.visits t
     set sort_order = m.pos
    from merged m
   where t.id = m.id and t.sort_order <> m.pos;
end;
$$;

-- Serialises every board mutation of one team's day, which removes deadlocks between
-- two supervisors dragging at the same moment.
create function private.lock_board(p_team_id uuid, p_date date)
returns void
language sql
security definer
set search_path = ''
as $$
  select pg_advisory_xact_lock(hashtextextended('board:' || p_team_id::text || ':' || p_date::text, 0));
$$;

-- ---------------------------------------------------------------------------
-- Visit generation from plans. Idempotent thanks to unique (plan_id, visit_date).
-- ---------------------------------------------------------------------------
create function private.generate_visits_for_org(
  p_org_id uuid,
  p_from date,
  p_to date,
  p_team_id uuid
)
returns integer
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_count integer;
begin
  insert into public.visits (
    org_id, team_id, client_id, plan_id, visit_date, window_start, window_end,
    duration_min, required_qualification_id, instructions, tasks)
  select p.org_id, c.team_id, p.client_id, p.id, d.day,
         (d.day + p.window_start) at time zone 'Europe/Helsinki',
         (d.day + p.window_end) at time zone 'Europe/Helsinki',
         p.duration_min, p.required_qualification_id, p.default_instructions, p.tasks
    from public.client_visit_plans p
    join public.clients c on c.id = p.client_id and c.org_id = p.org_id and c.is_active
   cross join lateral (
     select p_from + n as day from generate_series(0, p_to - p_from) as n
   ) d
   where p.org_id = p_org_id
     and p.is_active
     and (p_team_id is null or c.team_id = p_team_id)
     and extract(isodow from d.day)::smallint = any (p.weekdays)
     and d.day >= p.valid_from
     and (p.valid_to is null or d.day <= p.valid_to)
  on conflict (plan_id, visit_date) do nothing;

  get diagnostics v_count = row_count;
  return v_count;
end;
$$;

-- Nightly job: keep the next p_days days generated for every organisation.
create function private.generate_visits_all_orgs(p_days integer)
returns integer
language plpgsql
security definer
set search_path = ''
as $$
declare
  o record;
  v_total integer := 0;
begin
  for o in select id from public.organizations loop
    v_total := v_total
      + private.generate_visits_for_org(o.id, private.today(), private.today() + p_days, null);
  end loop;
  return v_total;
end;
$$;

-- Only the helpers used inside policies and check constraints are executable by clients.
grant execute on function private.today() to authenticated, service_role;
grant execute on function private.current_org_id() to authenticated, service_role;
grant execute on function private.current_staff_role() to authenticated, service_role;
grant execute on function private.is_supervisor() to authenticated, service_role;
grant execute on function private.current_team_id() to authenticated, service_role;
grant execute on function private.is_published(uuid, date) to authenticated, service_role;
grant execute on function private.has_published_visit_today(uuid) to authenticated, service_role;
grant execute on function private.valid_tasks(jsonb) to authenticated, service_role;
