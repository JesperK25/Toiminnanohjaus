-- Kotiohjaus · Adding a visit and editing its time on the schedule board
--
-- create_visit          a one-off visit for a client (no plan), optionally straight to an employee
-- update_visit_details  the time window, duration and required qualification of a planned visit
--
-- Both are supervisor-only SECURITY DEFINER functions with the same guarantees as the other
-- board RPCs: the board of that team and day is locked, the version is checked, and the
-- unassigned column stays in time order. On a published list the employee hears about it
-- through the existing visits_notify_changed trigger: a new visit is inserted unassigned and
-- then assigned in a separate update, so it notifies exactly like a visit moved onto the list.

-- Helsinki wall-clock times on a day -> the window as instants, or KO422.
create function private.visit_window(
  p_date date,
  p_start time,
  p_end time,
  p_duration_min integer,
  out window_start timestamptz,
  out window_end timestamptz
)
language plpgsql
stable
set search_path = ''
as $$
begin
  if p_date is null or p_start is null or p_end is null or p_duration_min is null then
    raise exception 'date, start, end and duration are required' using errcode = 'KO422';
  end if;
  window_start := (p_date + p_start) at time zone 'Europe/Helsinki';
  window_end := (p_date + p_end) at time zone 'Europe/Helsinki';
  if window_end <= window_start then
    raise exception 'the window must end after it starts' using errcode = 'KO422';
  end if;
  if p_duration_min not between 5 and 480 then
    raise exception 'duration must be 5-480 minutes' using errcode = 'KO422';
  end if;
  if p_duration_min > extract(epoch from (window_end - window_start)) / 60 then
    raise exception 'the visit does not fit in its window' using errcode = 'KO422';
  end if;
end;
$$;

-- A qualification of the caller's organisation, or null; anything else is KO422.
create function private.check_qualification(p_org_id uuid, p_qualification_id uuid)
returns void
language plpgsql
stable
set search_path = ''
as $$
begin
  if p_qualification_id is not null and not exists (
    select 1 from public.qualifications where id = p_qualification_id and org_id = p_org_id) then
    raise exception 'unknown qualification' using errcode = 'KO422';
  end if;
end;
$$;

-- ---------------------------------------------------------------------------
-- create_visit: a one-off visit ("lisäkäynti") for a client of the caller's organisation,
-- on the client's team board. Today or up to a year ahead.
-- ---------------------------------------------------------------------------
create function public.create_visit(
  p_client_id uuid,
  p_visit_date date,
  p_window_start time,
  p_window_end time,
  p_duration_min integer,
  p_required_qualification_id uuid default null,
  p_instructions text default null,
  p_assignee uuid default null
)
returns public.visits
language plpgsql
security definer
set search_path = ''
as $$
declare
  me public.staff := private.caller();
  c public.clients;
  v public.visits;
  w record;
begin
  if me.role <> 'supervisor' then
    raise exception 'only supervisors can add visits' using errcode = 'KO403';
  end if;

  select * into c from public.clients where id = p_client_id and org_id = me.org_id;
  if c.id is null then
    raise exception 'client not found' using errcode = 'KO404';
  end if;
  if not c.is_active then
    raise exception 'the client is not active' using errcode = 'KO422';
  end if;
  if p_visit_date is null
     or p_visit_date < private.today()
     or p_visit_date > private.today() + 365 then
    raise exception 'a visit can be added for today or up to a year ahead' using errcode = 'KO422';
  end if;
  w := private.visit_window(p_visit_date, p_window_start, p_window_end, p_duration_min);
  perform private.check_qualification(me.org_id, p_required_qualification_id);
  if p_assignee is not null and not exists (
    select 1 from public.staff s
     where s.user_id = p_assignee and s.org_id = me.org_id
       and s.role = 'employee' and s.is_active) then
    raise exception 'assignee must be an active employee of the organisation'
      using errcode = 'KO422';
  end if;

  perform private.lock_board(c.team_id, p_visit_date);

  insert into public.visits
    (org_id, team_id, client_id, visit_date, window_start, window_end, duration_min,
     required_qualification_id, instructions)
  values
    (me.org_id, c.team_id, c.id, p_visit_date, w.window_start, w.window_end, p_duration_min,
     p_required_qualification_id, nullif(btrim(p_instructions), ''))
  returning * into v;

  if p_assignee is null then
    perform private.renumber_column(c.team_id, p_visit_date, null, null, null);
  else
    -- Appended to the end of the employee's column.
    update public.visits set assigned_to = p_assignee where id = v.id;
    perform private.renumber_column(c.team_id, p_visit_date, p_assignee, v.id, null);
  end if;

  select * into v from public.visits where id = v.id;
  return v;
end;
$$;

-- ---------------------------------------------------------------------------
-- update_visit_details: time window, duration and required qualification of a planned
-- visit, today or later. The day stays the same.
-- ---------------------------------------------------------------------------
create function public.update_visit_details(
  p_visit_id uuid,
  p_expected_version integer,
  p_window_start time,
  p_window_end time,
  p_duration_min integer,
  p_required_qualification_id uuid default null
)
returns public.visits
language plpgsql
security definer
set search_path = ''
as $$
declare
  me public.staff := private.caller();
  v public.visits;
  w record;
  v_team uuid;
  v_date date;
begin
  if me.role <> 'supervisor' then
    raise exception 'only supervisors can edit visits' using errcode = 'KO403';
  end if;

  select team_id, visit_date into v_team, v_date
    from public.visits where id = p_visit_id and org_id = me.org_id;
  if not found then
    raise exception 'visit not found' using errcode = 'KO404';
  end if;

  perform private.lock_board(v_team, v_date);

  select * into v from public.visits where id = p_visit_id for update;
  if v.version <> p_expected_version then
    raise exception 'visit was changed by someone else' using errcode = 'KO409';
  end if;
  if v.status <> 'planned' then
    raise exception 'only planned visits can be changed' using errcode = 'KO422';
  end if;
  if v.visit_date < private.today() then
    raise exception 'a past visit cannot be changed' using errcode = 'KO422';
  end if;
  w := private.visit_window(v.visit_date, p_window_start, p_window_end, p_duration_min);
  perform private.check_qualification(me.org_id, p_required_qualification_id);

  update public.visits
     set window_start = w.window_start,
         window_end = w.window_end,
         duration_min = p_duration_min,
         required_qualification_id = p_required_qualification_id
   where id = v.id;

  if v.assigned_to is null then
    perform private.renumber_column(v.team_id, v.visit_date, null, null, null);
  end if;

  select * into v from public.visits where id = p_visit_id;
  return v;
end;
$$;

grant execute on function public.create_visit(uuid, date, time, time, integer, uuid, text, uuid)
  to authenticated, service_role;
grant execute on function public.update_visit_details(uuid, integer, time, time, integer, uuid)
  to authenticated, service_role;
