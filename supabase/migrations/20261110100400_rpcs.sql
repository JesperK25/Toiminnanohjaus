-- Kotiohjaus · 05 RPCs
-- All are SECURITY DEFINER with an empty search_path and do their own authorisation.
-- Error codes (SQLSTATE), readable by clients as `error.code`:
--   KO401 not an active staff member      KO403 forbidden
--   KO404 not found                       KO405 append-only table
--   KO409 version conflict                KO422 invalid input or state

-- ---------------------------------------------------------------------------
-- assign_visit: move a visit to a column (employee or unassigned) and index.
-- ---------------------------------------------------------------------------
create function public.assign_visit(
  p_visit_id uuid,
  p_assignee uuid,
  p_target_index integer,
  p_expected_version integer
)
returns setof public.visits
language plpgsql
security definer
set search_path = ''
as $$
declare
  me public.staff := private.caller();
  v public.visits;
  v_team uuid;
  v_date date;
  v_old uuid;
begin
  if me.role <> 'supervisor' then
    raise exception 'only supervisors can assign visits' using errcode = 'KO403';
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
    raise exception 'only planned visits can be moved' using errcode = 'KO422';
  end if;
  if p_assignee is not null and not exists (
    select 1 from public.staff s
     where s.user_id = p_assignee and s.org_id = me.org_id
       and s.role = 'employee' and s.is_active) then
    raise exception 'assignee must be an active employee of the organisation'
      using errcode = 'KO422';
  end if;

  v_old := v.assigned_to;

  update public.visits
     set assigned_to = p_assignee
   where id = p_visit_id and assigned_to is distinct from p_assignee;

  perform private.renumber_column(v_team, v_date, p_assignee, p_visit_id, p_target_index);
  if v_old is distinct from p_assignee then
    perform private.renumber_column(v_team, v_date, v_old, null, null);
  end if;

  return query
    select x.*
      from public.visits x
     where x.team_id = v_team and x.visit_date = v_date
       and (x.assigned_to is not distinct from v_old or x.assigned_to is not distinct from p_assignee)
     order by x.assigned_to nulls first, x.sort_order;
end;
$$;

-- ---------------------------------------------------------------------------
-- bulk_assign: used by "copy previous week". items = [{visit_id, assignee, expected_version}].
-- Each visit is appended to the end of its assignee's column, in the given order.
-- One transaction: either every item is applied or none.
-- ---------------------------------------------------------------------------
create function public.bulk_assign(p_team_id uuid, p_visit_date date, p_items jsonb)
returns setof public.visits
language plpgsql
security definer
set search_path = ''
as $$
declare
  me public.staff := private.caller();
  item jsonb;
  v public.visits;
  v_assignee uuid;
  v_next integer;
begin
  if me.role <> 'supervisor' then
    raise exception 'only supervisors can assign visits' using errcode = 'KO403';
  end if;
  if not exists (select 1 from public.teams t where t.id = p_team_id and t.org_id = me.org_id) then
    raise exception 'team not found' using errcode = 'KO404';
  end if;
  if p_items is null or jsonb_typeof(p_items) <> 'array' then
    raise exception 'items must be an array' using errcode = 'KO422';
  end if;

  perform private.lock_board(p_team_id, p_visit_date);

  for item in select * from jsonb_array_elements(p_items) loop
    v_assignee := (item ->> 'assignee')::uuid;

    select * into v
      from public.visits
     where id = (item ->> 'visit_id')::uuid
       and org_id = me.org_id and team_id = p_team_id and visit_date = p_visit_date
       for update;
    if not found then
      raise exception 'visit not found' using errcode = 'KO404';
    end if;
    if v.version <> (item ->> 'expected_version')::integer then
      raise exception 'visit was changed by someone else' using errcode = 'KO409';
    end if;
    if v.status <> 'planned' then
      raise exception 'only planned visits can be moved' using errcode = 'KO422';
    end if;
    if v_assignee is null or not exists (
      select 1 from public.staff s
       where s.user_id = v_assignee and s.org_id = me.org_id
         and s.role = 'employee' and s.is_active) then
      raise exception 'assignee must be an active employee of the organisation'
        using errcode = 'KO422';
    end if;

    select coalesce(max(x.sort_order), -1) + 1 into v_next
      from public.visits x
     where x.team_id = p_team_id and x.visit_date = p_visit_date
       and x.assigned_to = v_assignee and x.id <> v.id;

    update public.visits set assigned_to = v_assignee, sort_order = v_next where id = v.id;
  end loop;

  perform private.renumber_column(p_team_id, p_visit_date, null, null, null);

  return query
    select x.*
      from public.visits x
     where x.team_id = p_team_id and x.visit_date = p_visit_date
     order by x.assigned_to nulls first, x.sort_order;
end;
$$;

-- ---------------------------------------------------------------------------
-- transition_visit: the ONLY place where visit status changes.
--   planned -> in_progress   assignee, list published, visit is today
--   in_progress -> done      assignee
--   planned -> cancelled     supervisor
--   planned -> missed        supervisor
-- ---------------------------------------------------------------------------
create function public.transition_visit(
  p_visit_id uuid,
  p_to_status public.visit_status,
  p_expected_version integer,
  p_reason text default null
)
returns public.visits
language plpgsql
security definer
set search_path = ''
as $$
declare
  me public.staff := private.caller();
  v public.visits;
begin
  select * into v from public.visits where id = p_visit_id and org_id = me.org_id for update;
  if not found then
    raise exception 'visit not found' using errcode = 'KO404';
  end if;

  if me.role = 'employee' and (
       v.assigned_to is distinct from me.user_id
       or not private.is_published(v.team_id, v.visit_date)) then
    raise exception 'this is not your visit' using errcode = 'KO403';
  end if;

  if v.version <> p_expected_version then
    raise exception 'visit was changed by someone else' using errcode = 'KO409';
  end if;

  if v.status = 'planned' and p_to_status = 'in_progress' then
    if me.role <> 'employee' then
      raise exception 'only the assigned employee can start a visit' using errcode = 'KO403';
    end if;
    if v.visit_date <> private.today() then
      raise exception 'a visit can only be started on its own day' using errcode = 'KO422';
    end if;
    update public.visits
       set status = 'in_progress', started_at = now()
     where id = v.id
    returning * into v;

  elsif v.status = 'in_progress' and p_to_status = 'done' then
    if me.role <> 'employee' then
      raise exception 'only the assigned employee can end a visit' using errcode = 'KO403';
    end if;
    update public.visits
       set status = 'done', ended_at = now()
     where id = v.id
    returning * into v;

  elsif v.status = 'planned' and p_to_status in ('cancelled', 'missed') then
    if me.role <> 'supervisor' then
      raise exception 'only supervisors can cancel a visit' using errcode = 'KO403';
    end if;
    update public.visits
       set status = p_to_status, cancel_reason = nullif(btrim(p_reason), '')
     where id = v.id
    returning * into v;

  else
    raise exception 'invalid transition % -> %', v.status, p_to_status using errcode = 'KO422';
  end if;

  return v;
end;
$$;

-- ---------------------------------------------------------------------------
-- update_visit_instructions: optionally also updates the plan's defaults and the
-- future planned visits of the same plan.
-- ---------------------------------------------------------------------------
create function public.update_visit_instructions(
  p_visit_id uuid,
  p_instructions text,
  p_tasks jsonb,
  p_apply_to_future boolean,
  p_expected_version integer
)
returns public.visits
language plpgsql
security definer
set search_path = ''
as $$
declare
  me public.staff := private.caller();
  v public.visits;
  v_instructions text := nullif(btrim(p_instructions), '');
  v_tasks jsonb := coalesce(p_tasks, '[]'::jsonb);
begin
  if me.role <> 'supervisor' then
    raise exception 'only supervisors can edit instructions' using errcode = 'KO403';
  end if;
  if not private.valid_tasks(v_tasks) then
    raise exception 'tasks must be an array of {id, label}' using errcode = 'KO422';
  end if;

  select * into v from public.visits where id = p_visit_id and org_id = me.org_id for update;
  if not found then
    raise exception 'visit not found' using errcode = 'KO404';
  end if;
  if v.version <> p_expected_version then
    raise exception 'visit was changed by someone else' using errcode = 'KO409';
  end if;

  update public.visits
     set instructions = v_instructions, tasks = v_tasks
   where id = v.id
  returning * into v;

  if coalesce(p_apply_to_future, false) and v.plan_id is not null then
    update public.client_visit_plans
       set default_instructions = v_instructions, tasks = v_tasks
     where id = v.plan_id and org_id = me.org_id;

    update public.visits
       set instructions = v_instructions, tasks = v_tasks
     where plan_id = v.plan_id and org_id = me.org_id
       and visit_date > v.visit_date and status = 'planned';
  end if;

  return v;
end;
$$;

-- ---------------------------------------------------------------------------
-- generate_visits: build visits from plans. Idempotent. Returns the number created.
-- ---------------------------------------------------------------------------
create function public.generate_visits(p_from date, p_to date, p_team_id uuid default null)
returns integer
language plpgsql
security definer
set search_path = ''
as $$
declare
  me public.staff := private.caller();
begin
  if me.role <> 'supervisor' then
    raise exception 'only supervisors can generate visits' using errcode = 'KO403';
  end if;
  if p_from is null or p_to is null or p_to < p_from or p_to - p_from > 62 then
    raise exception 'date range must be 1 to 63 days' using errcode = 'KO422';
  end if;
  if p_team_id is not null and not exists (
    select 1 from public.teams t where t.id = p_team_id and t.org_id = me.org_id) then
    raise exception 'team not found' using errcode = 'KO404';
  end if;

  return private.generate_visits_for_org(me.org_id, p_from, p_to, p_team_id);
end;
$$;

-- ---------------------------------------------------------------------------
-- publish_list: publish (or re-publish) one team's day. Returns per-employee counts,
-- which the publish-list Edge Function uses for the push notifications.
-- ---------------------------------------------------------------------------
create function public.publish_list(p_team_id uuid, p_visit_date date)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  me public.staff := private.caller();
  v_pub public.list_publications;
  v_employees jsonb;
begin
  if me.role <> 'supervisor' then
    raise exception 'only supervisors can publish a list' using errcode = 'KO403';
  end if;
  if not exists (select 1 from public.teams t where t.id = p_team_id and t.org_id = me.org_id) then
    raise exception 'team not found' using errcode = 'KO404';
  end if;
  if p_visit_date is null or p_visit_date < private.today() then
    raise exception 'a past day cannot be published' using errcode = 'KO422';
  end if;

  insert into public.list_publications (org_id, team_id, visit_date, published_at, published_by)
  values (me.org_id, p_team_id, p_visit_date, now(), me.user_id)
  on conflict (team_id, visit_date)
    do update set published_at = excluded.published_at, published_by = excluded.published_by
  returning * into v_pub;

  select coalesce(
           jsonb_agg(jsonb_build_object('user_id', x.assigned_to, 'visit_count', x.cnt)
                     order by x.assigned_to),
           '[]'::jsonb)
    into v_employees
    from (select assigned_to, count(*)::integer as cnt
            from public.visits
           where team_id = p_team_id and visit_date = p_visit_date
             and assigned_to is not null and status <> 'cancelled'
           group by assigned_to) x;

  return jsonb_build_object(
    'org_id', me.org_id,
    'team_id', p_team_id,
    'visit_date', p_visit_date,
    'published_at', v_pub.published_at,
    'employees', v_employees);
end;
$$;

-- ---------------------------------------------------------------------------
-- Sensitive reads. Each one writes the access log in the same transaction.
-- ---------------------------------------------------------------------------
create function private.documentation_json(p_client_id uuid, p_from timestamptz, p_to timestamptz)
returns jsonb
language sql
stable
security definer
set search_path = ''
as $$
  select coalesce(
    jsonb_agg(
      jsonb_build_object(
        'id', d.id,
        'visit_id', d.visit_id,
        'body', d.body,
        'completed_tasks', d.completed_tasks,
        'corrects_id', d.corrects_id,
        'author_id', d.author_id,
        'author_name', s.full_name,
        'client_created_at', d.client_created_at,
        'created_at', d.created_at)
      order by d.created_at desc),
    '[]'::jsonb)
    from public.documentation d
    join public.staff s on s.user_id = d.author_id
   where d.client_id = p_client_id
     and d.created_at >= p_from
     and d.created_at < p_to;
$$;

create function private.client_json(p_client_id uuid)
returns jsonb
language sql
stable
security definer
set search_path = ''
as $$
  select jsonb_build_object(
    'client', jsonb_build_object(
      'id', c.id,
      'team_id', c.team_id,
      'full_name', c.full_name,
      'street_address', c.street_address,
      'postal_code', c.postal_code,
      'city', c.city,
      'is_active', c.is_active),
    'details', jsonb_build_object(
      'phone', d.phone,
      'access_instructions', d.access_instructions,
      'important_notes', d.important_notes,
      'updated_at', d.updated_at))
    from public.clients c
    left join public.client_details d on d.client_id = c.id
   where c.id = p_client_id;
$$;

-- E: own visit + published + today. Returns client, details and the last 7 days of documentation.
create function public.get_client_for_visit(p_visit_id uuid)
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
     or v.status = 'cancelled'
     or v.visit_date <> private.today()
     or not private.is_published(v.team_id, v.visit_date) then
    raise exception 'client data is available only for your own published visits today'
      using errcode = 'KO403';
  end if;

  insert into public.access_log (org_id, user_id, client_id, visit_id, action)
  values (me.org_id, me.user_id, v.client_id, v.id, 'view_client'),
         (me.org_id, me.user_id, v.client_id, v.id, 'view_documentation');

  return private.client_json(v.client_id)
    || jsonb_build_object(
         'documentation',
         private.documentation_json(v.client_id, now() - interval '7 days', now() + interval '1 minute'));
end;
$$;

-- S: client basics + sensitive details.
create function public.get_client(p_client_id uuid)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  me public.staff := private.caller();
begin
  if me.role <> 'supervisor'
     or not exists (select 1 from public.clients c where c.id = p_client_id and c.org_id = me.org_id) then
    raise exception 'client not found' using errcode = 'KO404';
  end if;

  insert into public.access_log (org_id, user_id, client_id, action)
  values (me.org_id, me.user_id, p_client_id, 'view_client');

  return private.client_json(p_client_id);
end;
$$;

-- S: documentation for a date range (Helsinki days, both inclusive).
create function public.get_client_documentation(p_client_id uuid, p_from date, p_to date)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  me public.staff := private.caller();
begin
  if me.role <> 'supervisor'
     or not exists (select 1 from public.clients c where c.id = p_client_id and c.org_id = me.org_id) then
    raise exception 'client not found' using errcode = 'KO404';
  end if;
  if p_from is null or p_to is null or p_to < p_from then
    raise exception 'invalid date range' using errcode = 'KO422';
  end if;

  insert into public.access_log (org_id, user_id, client_id, action)
  values (me.org_id, me.user_id, p_client_id, 'view_documentation');

  return private.documentation_json(
    p_client_id,
    p_from::timestamp at time zone 'Europe/Helsinki',
    (p_to + 1)::timestamp at time zone 'Europe/Helsinki');
end;
$$;

-- S: write the sensitive fields.
create function public.upsert_client_details(
  p_client_id uuid,
  p_phone text,
  p_access_instructions text,
  p_important_notes text
)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  me public.staff := private.caller();
begin
  if me.role <> 'supervisor'
     or not exists (select 1 from public.clients c where c.id = p_client_id and c.org_id = me.org_id) then
    raise exception 'client not found' using errcode = 'KO404';
  end if;

  insert into public.client_details (
    client_id, org_id, phone, access_instructions, important_notes, updated_at, updated_by)
  values (
    p_client_id, me.org_id, nullif(btrim(p_phone), ''), nullif(btrim(p_access_instructions), ''),
    nullif(btrim(p_important_notes), ''), now(), me.user_id)
  on conflict (client_id) do update
    set phone = excluded.phone,
        access_instructions = excluded.access_instructions,
        important_notes = excluded.important_notes,
        updated_at = excluded.updated_at,
        updated_by = excluded.updated_by;
end;
$$;

-- ---------------------------------------------------------------------------
-- add_documentation: append-only. Idempotent on p_id so offline retries are safe.
--   E: own visit that is in progress or done. The visit must be today; yesterday is also
--      accepted so a note written offline just before midnight is not lost.
--   E/S: a correction (p_corrects_id). Employees can correct only their own notes.
-- org_id and client_id are always derived on the server.
-- ---------------------------------------------------------------------------
create function public.add_documentation(
  p_id uuid,
  p_visit_id uuid,
  p_body text,
  p_completed_tasks jsonb default '[]'::jsonb,
  p_corrects_id uuid default null,
  p_client_created_at timestamptz default null
)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  me public.staff := private.caller();
  v public.visits;
  existing public.documentation;
  orig public.documentation;
  v_id uuid := coalesce(p_id, gen_random_uuid());
  v_tasks jsonb := coalesce(p_completed_tasks, '[]'::jsonb);
begin
  select * into existing from public.documentation where id = v_id;
  if found then
    if existing.author_id = me.user_id and existing.org_id = me.org_id then
      return existing.id;
    end if;
    raise exception 'documentation id is already in use' using errcode = 'KO409';
  end if;

  if coalesce(btrim(p_body), '') = '' then
    raise exception 'documentation text is required' using errcode = 'KO422';
  end if;
  if jsonb_typeof(v_tasks) <> 'array' then
    raise exception 'completed_tasks must be an array' using errcode = 'KO422';
  end if;

  if p_corrects_id is not null then
    select * into orig from public.documentation where id = p_corrects_id and org_id = me.org_id;
    if not found then
      raise exception 'documentation to correct was not found' using errcode = 'KO404';
    end if;
    if me.role = 'employee' and orig.author_id <> me.user_id then
      raise exception 'you can only correct your own documentation' using errcode = 'KO403';
    end if;

    insert into public.documentation (
      id, org_id, client_id, visit_id, author_id, body, completed_tasks, corrects_id, client_created_at)
    values (
      v_id, orig.org_id, orig.client_id, orig.visit_id, me.user_id, btrim(p_body), v_tasks,
      orig.id, p_client_created_at);
    return v_id;
  end if;

  if me.role <> 'employee' then
    raise exception 'supervisors can only add corrections' using errcode = 'KO403';
  end if;

  select * into v from public.visits where id = p_visit_id and org_id = me.org_id;
  if not found or v.assigned_to is distinct from me.user_id then
    raise exception 'this is not your visit' using errcode = 'KO403';
  end if;
  if v.status not in ('in_progress', 'done') then
    raise exception 'the visit must be started before it can be documented' using errcode = 'KO422';
  end if;
  if v.visit_date > private.today() or v.visit_date < private.today() - 1 then
    raise exception 'the visit can no longer be documented' using errcode = 'KO422';
  end if;

  insert into public.documentation (
    id, org_id, client_id, visit_id, author_id, body, completed_tasks, client_created_at)
  values (v_id, v.org_id, v.client_id, v.id, me.user_id, btrim(p_body), v_tasks, p_client_created_at);
  return v_id;
end;
$$;

-- ---------------------------------------------------------------------------
-- report_incident: E, own published visit today.
-- ---------------------------------------------------------------------------
create function public.report_incident(
  p_visit_id uuid,
  p_type public.incident_type,
  p_message text default null
)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  me public.staff := private.caller();
  v public.visits;
  v_id uuid;
begin
  select * into v from public.visits where id = p_visit_id and org_id = me.org_id;
  if not found
     or me.role <> 'employee'
     or v.assigned_to is distinct from me.user_id
     or v.visit_date <> private.today()
     or not private.is_published(v.team_id, v.visit_date) then
    raise exception 'incidents can be reported only for your own visits today'
      using errcode = 'KO403';
  end if;

  insert into public.incidents (org_id, visit_id, reported_by, type, message)
  values (me.org_id, v.id, me.user_id, p_type, nullif(btrim(p_message), ''))
  returning id into v_id;
  return v_id;
end;
$$;

-- ---------------------------------------------------------------------------
-- Push tokens. A token that changes hands (shared device) moves to the current user.
-- ---------------------------------------------------------------------------
create function public.register_push_token(p_token text, p_platform text)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  me public.staff := private.caller();
begin
  if p_token is null or p_token !~ '^Expo(nent)?PushToken\[[^\]]+\]$' then
    raise exception 'not an Expo push token' using errcode = 'KO422';
  end if;
  if p_platform is null or p_platform not in ('android', 'ios') then
    raise exception 'platform must be android or ios' using errcode = 'KO422';
  end if;

  insert into public.push_tokens (user_id, expo_push_token, platform)
  values (me.user_id, p_token, p_platform)
  on conflict (expo_push_token) do update
    set user_id = excluded.user_id, platform = excluded.platform, last_seen_at = now();
end;
$$;

create function public.unregister_push_token(p_token text)
returns void
language sql
security definer
set search_path = ''
as $$
  delete from public.push_tokens
   where expo_push_token = p_token and user_id = (select auth.uid());
$$;

-- ---------------------------------------------------------------------------
-- mark_late_visits: service role only (called by the check-late-visits Edge Function).
-- Published visits that are still planned after their window ended, alerted once.
-- ---------------------------------------------------------------------------
create function public.mark_late_visits()
returns table (visit_id uuid, org_id uuid, team_id uuid, window_end timestamptz)
language sql
security definer
set search_path = ''
as $$
  update public.visits v
     set late_alerted_at = now()
   where v.status = 'planned'
     and v.late_alerted_at is null
     and v.assigned_to is not null
     and v.window_end < now()
     and v.visit_date >= private.today() - 1
     and exists (
       select 1 from public.list_publications p
        where p.team_id = v.team_id and p.visit_date = v.visit_date)
  returning v.id, v.org_id, v.team_id, v.window_end;
$$;

-- ---------------------------------------------------------------------------
-- Privileges: nothing for anon or PUBLIC.
-- ---------------------------------------------------------------------------
revoke all on all functions in schema public from public, anon, authenticated;

grant execute on function public.assign_visit(uuid, uuid, integer, integer) to authenticated, service_role;
grant execute on function public.bulk_assign(uuid, date, jsonb) to authenticated, service_role;
grant execute on function public.transition_visit(uuid, public.visit_status, integer, text) to authenticated, service_role;
grant execute on function public.update_visit_instructions(uuid, text, jsonb, boolean, integer) to authenticated, service_role;
grant execute on function public.generate_visits(date, date, uuid) to authenticated, service_role;
grant execute on function public.publish_list(uuid, date) to authenticated, service_role;
grant execute on function public.get_client_for_visit(uuid) to authenticated, service_role;
grant execute on function public.get_client(uuid) to authenticated, service_role;
grant execute on function public.get_client_documentation(uuid, date, date) to authenticated, service_role;
grant execute on function public.upsert_client_details(uuid, text, text, text) to authenticated, service_role;
grant execute on function public.add_documentation(uuid, uuid, text, jsonb, uuid, timestamptz) to authenticated, service_role;
grant execute on function public.report_incident(uuid, public.incident_type, text) to authenticated, service_role;
grant execute on function public.register_push_token(text, text) to authenticated, service_role;
grant execute on function public.unregister_push_token(text) to authenticated, service_role;
grant execute on function public.mark_late_visits() to service_role;
