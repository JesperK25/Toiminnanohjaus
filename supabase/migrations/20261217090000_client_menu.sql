-- Kotiohjaus · 09 the client menu in the employee app
--
-- The visit screen gets a client menu: basic details, a calendar of the client's coming
-- visits, the journal (documentation), notes ("muistilaput") and incident reports.
--
-- Who may open it:
--   * a supervisor of the client's organisation, and
--   * an employee who has a published, non-cancelled visit to the client TODAY.
-- The same rule as before for sensitive client data: on the day of the visit only.
--
-- Every read is written to the access log, one row per call:
--
--   get_client(client)            basics and sensitive details   'view_client'
--   get_client_calendar(client)   visits today .. +30 days        'view_client_calendar'
--   get_client_journal(client)    documentation, last 30 days     'view_documentation'
--   get_client_notes(client)      active notes                    'view_client_notes'
--   get_client_incidents(client)  incident reports, last 30 days  'view_incidents'
--
-- Decisions taken with the product owner:
--   * The calendar shows who is coming on days whose list is published. Days that are not
--     published show the time only ("Lista julkaistaan <the day before>" in the app).
--   * The journal covers 30 days (the visit screen used to show 7).
--   * Incident reports show every report about the client from 30 days, not only the
--     employee's own, so the next nurse knows that the door was not opened yesterday.
--
-- The visit screen no longer shows documentation, so get_client_for_visit stops returning
-- it and stops logging 'view_documentation' for a read that no longer happens. The visit's
-- own completed tasks come with get_my_visit instead.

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
    'view_team_list',
    'view_client_calendar',
    'view_client_notes',
    'view_incidents'
  ));

-- ---------------------------------------------------------------------------
-- Who may look at a client
-- ---------------------------------------------------------------------------
create function private.can_view_client(p_client_id uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
           select 1
             from public.clients c
             join public.staff s on s.org_id = c.org_id
            where c.id = p_client_id
              and s.user_id = (select auth.uid())
              and s.is_active
              and s.role = 'supervisor')
      or private.has_published_visit_today(p_client_id);
$$;

-- ---------------------------------------------------------------------------
-- get_client: now also for an employee on the day of their visit
-- ---------------------------------------------------------------------------
create or replace function public.get_client(p_client_id uuid)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  me public.staff := private.caller();
begin
  if not private.can_view_client(p_client_id) then
    raise exception 'client not found' using errcode = 'KO404';
  end if;

  insert into public.access_log (org_id, user_id, client_id, action)
  values (me.org_id, me.user_id, p_client_id, 'view_client');

  return private.client_json(p_client_id);
end;
$$;

-- ---------------------------------------------------------------------------
-- get_client_for_visit: client and sensitive details, without documentation
-- ---------------------------------------------------------------------------
create or replace function public.get_client_for_visit(p_visit_id uuid)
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
  values (me.org_id, me.user_id, v.client_id, v.id, 'view_client');

  return private.client_json(v.client_id);
end;
$$;

-- ---------------------------------------------------------------------------
-- get_my_visit: unchanged access rules, plus the visit's own completed tasks
-- ---------------------------------------------------------------------------
-- completed_tasks: the task ids ticked in this visit's own documentation. Nothing from
-- other visits, so it reveals no more than the visit itself.
create or replace function public.get_my_visit(p_visit_id uuid)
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
    end,
    'completed_tasks', coalesce(
      (select jsonb_agg(distinct t.value)
         from public.documentation d
         cross join lateral jsonb_array_elements_text(d.completed_tasks) as t(value)
        where d.visit_id = v.id),
      '[]'::jsonb));
end;
$$;

-- ---------------------------------------------------------------------------
-- get_client_calendar: the client's visits from today to 30 days ahead
-- ---------------------------------------------------------------------------
create function public.get_client_calendar(p_client_id uuid)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  me public.staff := private.caller();
  v_result jsonb;
begin
  if not private.can_view_client(p_client_id) then
    raise exception 'client not found' using errcode = 'KO404';
  end if;

  select coalesce(
           jsonb_agg(
             jsonb_build_object(
               'visit_id', x.id,
               'visit_date', x.visit_date,
               'window_start', x.window_start,
               'window_end', x.window_end,
               'duration_min', x.duration_min,
               'status', x.status,
               'published', x.published,
               -- Who is coming is known only once the day's list is published.
               'assignee_name', case when x.published then x.assignee_name end,
               'mine', x.published and x.assigned_to is not distinct from me.user_id)
             order by x.window_start, x.id),
           '[]'::jsonb)
    into v_result
    from (
      select v.id, v.visit_date, v.window_start, v.window_end, v.duration_min, v.status,
             v.assigned_to, s.full_name as assignee_name,
             private.is_published(v.team_id, v.visit_date) as published
        from public.visits v
        left join public.staff s on s.user_id = v.assigned_to
       where v.client_id = p_client_id
         and v.org_id = me.org_id
         and v.visit_date between private.today() and private.today() + 30
         and v.status <> 'cancelled'
    ) x;

  insert into public.access_log (org_id, user_id, client_id, action)
  values (me.org_id, me.user_id, p_client_id, 'view_client_calendar');

  return v_result;
end;
$$;

-- ---------------------------------------------------------------------------
-- get_client_journal: the client's documentation from the last 30 days
-- ---------------------------------------------------------------------------
create function public.get_client_journal(p_client_id uuid)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  me public.staff := private.caller();
begin
  if not private.can_view_client(p_client_id) then
    raise exception 'client not found' using errcode = 'KO404';
  end if;

  insert into public.access_log (org_id, user_id, client_id, action)
  values (me.org_id, me.user_id, p_client_id, 'view_documentation');

  return private.documentation_json(
    p_client_id, now() - interval '30 days', now() + interval '1 minute');
end;
$$;

-- ---------------------------------------------------------------------------
-- get_client_incidents: every incident report about the client from 30 days
-- ---------------------------------------------------------------------------
create function public.get_client_incidents(p_client_id uuid)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  me public.staff := private.caller();
  v_result jsonb;
begin
  if not private.can_view_client(p_client_id) then
    raise exception 'client not found' using errcode = 'KO404';
  end if;

  select coalesce(
           jsonb_agg(
             jsonb_build_object(
               'id', i.id,
               'type', i.type,
               'message', i.message,
               'created_at', i.created_at,
               'visit_date', v.visit_date,
               'reported_by_name', r.full_name,
               'resolved_at', i.resolved_at,
               'resolved_by_name', rb.full_name)
             order by i.created_at desc),
           '[]'::jsonb)
    into v_result
    from public.incidents i
    join public.visits v on v.id = i.visit_id
    join public.staff r on r.user_id = i.reported_by
    left join public.staff rb on rb.user_id = i.resolved_by
   where v.client_id = p_client_id
     and i.org_id = me.org_id
     and i.created_at >= now() - interval '30 days';

  insert into public.access_log (org_id, user_id, client_id, action)
  values (me.org_id, me.user_id, p_client_id, 'view_incidents');

  return v_result;
end;
$$;

-- ---------------------------------------------------------------------------
-- Muistilaput: short notes about a client
-- ---------------------------------------------------------------------------
-- A note is never edited or deleted. A supervisor archives one that is out of date, and
-- archived notes are no longer shown. No direct access: notes are read and written
-- through the functions below, and every read is logged.
create table public.client_notes (
  id uuid primary key default gen_random_uuid(),
  org_id uuid not null,
  client_id uuid not null,
  author_id uuid not null,
  body text not null check (length(btrim(body)) between 1 and 500),
  created_at timestamptz not null default now(),
  archived_at timestamptz,
  archived_by uuid,
  check ((archived_at is null) = (archived_by is null)),
  foreign key (org_id, client_id) references public.clients (org_id, id),
  foreign key (org_id, author_id) references public.staff (org_id, user_id),
  foreign key (org_id, archived_by) references public.staff (org_id, user_id)
);
create index client_notes_client_idx on public.client_notes (client_id, created_at desc);

alter table public.client_notes enable row level security;
create policy client_notes_deny_all on public.client_notes
  as restrictive for all to public
  using (false) with check (false);
grant all on public.client_notes to service_role;

-- Only archiving is allowed, once, for every role including the service role.
create function private.client_notes_guard()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if tg_op = 'DELETE' then
    raise exception 'client notes cannot be deleted; archive the note instead'
      using errcode = 'KO405';
  end if;
  if (new.id, new.org_id, new.client_id, new.author_id, new.body, new.created_at)
       is distinct from
     (old.id, old.org_id, old.client_id, old.author_id, old.body, old.created_at)
     or old.archived_at is not null then
    raise exception 'a client note cannot be changed, only archived once'
      using errcode = 'KO405';
  end if;
  return new;
end;
$$;

create trigger client_notes_guard
  before update or delete on public.client_notes
  for each row execute function private.client_notes_guard();
create trigger client_notes_no_truncate
  before truncate on public.client_notes
  for each statement execute function private.raise_immutable();

create function public.get_client_notes(p_client_id uuid)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  me public.staff := private.caller();
  v_result jsonb;
begin
  if not private.can_view_client(p_client_id) then
    raise exception 'client not found' using errcode = 'KO404';
  end if;

  select coalesce(
           jsonb_agg(
             jsonb_build_object(
               'id', n.id,
               'body', n.body,
               'author_name', s.full_name,
               'created_at', n.created_at)
             order by n.created_at desc),
           '[]'::jsonb)
    into v_result
    from public.client_notes n
    join public.staff s on s.user_id = n.author_id
   where n.client_id = p_client_id
     and n.org_id = me.org_id
     and n.archived_at is null;

  insert into public.access_log (org_id, user_id, client_id, action)
  values (me.org_id, me.user_id, p_client_id, 'view_client_notes');

  return v_result;
end;
$$;

-- Anyone who may look at the client may add a note.
create function public.add_client_note(p_client_id uuid, p_body text)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  me public.staff := private.caller();
  v_body text := btrim(coalesce(p_body, ''));
  v_id uuid;
begin
  if not private.can_view_client(p_client_id) then
    raise exception 'client not found' using errcode = 'KO404';
  end if;
  if v_body = '' or length(v_body) > 500 then
    raise exception 'a note is 1 to 500 characters' using errcode = 'KO422';
  end if;

  insert into public.client_notes (org_id, client_id, author_id, body)
  values (me.org_id, p_client_id, me.user_id, v_body)
  returning id into v_id;
  return v_id;
end;
$$;

-- Supervisors archive notes that are out of date.
create function public.archive_client_note(p_note_id uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  me public.staff := private.caller();
begin
  if me.role <> 'supervisor' then
    raise exception 'only supervisors can archive notes' using errcode = 'KO403';
  end if;

  update public.client_notes
     set archived_at = now(), archived_by = me.user_id
   where id = p_note_id
     and org_id = me.org_id
     and archived_at is null;
  if not found then
    raise exception 'note not found' using errcode = 'KO404';
  end if;
end;
$$;

-- ---------------------------------------------------------------------------
-- The calendar shows a month, so keep a month of visits generated
-- ---------------------------------------------------------------------------
-- cron.schedule() with an existing job name updates that job.
select cron.schedule(
  'kotiohjaus-generate-visits', '15 1 * * *',
  $job$select private.generate_visits_all_orgs(31)$job$);

-- ---------------------------------------------------------------------------
-- Grants
-- ---------------------------------------------------------------------------
revoke all on function public.get_client_calendar(uuid) from public, anon;
revoke all on function public.get_client_journal(uuid) from public, anon;
revoke all on function public.get_client_incidents(uuid) from public, anon;
revoke all on function public.get_client_notes(uuid) from public, anon;
revoke all on function public.add_client_note(uuid, text) from public, anon;
revoke all on function public.archive_client_note(uuid) from public, anon;

grant execute on function public.get_client_calendar(uuid) to authenticated, service_role;
grant execute on function public.get_client_journal(uuid) to authenticated, service_role;
grant execute on function public.get_client_incidents(uuid) to authenticated, service_role;
grant execute on function public.get_client_notes(uuid) to authenticated, service_role;
grant execute on function public.add_client_note(uuid, text) to authenticated, service_role;
grant execute on function public.archive_client_note(uuid) to authenticated, service_role;
