-- Kotiohjaus · 10 the client menu, phase 2: care plan, medications, risks, attachments
--
-- Four more sections in the client menu. The same rules as in phase 1:
--   * who may open them: a supervisor of the client's organisation, or an employee with a
--     published, non-cancelled visit to the client TODAY (private.can_view_client),
--   * every read writes one access-log row with its own action,
--   * only supervisors change them, and nothing is ever edited in place:
--
--   care plan        a new version on every save; earlier versions stay      'view_care_plan'
--   medications      a dose is never edited: end the old one, add a new one  'view_medications'
--   risk assessment  a new assessment on every save; earlier ones stay       'view_risks'
--   attachments      a supervisor uploads; files are archived, not deleted   'view_attachments'
--                    opening one file is logged on its own                   'open_attachment'
--
-- Files live in the private storage bucket `client-attachments` at <client_id>/<attachment_id>.
-- Supervisors may upload into it; nobody may read it directly. A file is opened through the
-- `attachment-url` Edge Function, which calls open_client_attachment as the user (logged,
-- access checked) and only then signs a URL that is valid for 60 seconds.
--
-- EVERYTHING IN THE DEMO DATA IS FICTIONAL, the medications included. Not medical guidance.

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
    'view_incidents',
    'view_care_plan',
    'view_medications',
    'view_risks',
    'view_attachments',
    'open_attachment'
  ));

-- ---------------------------------------------------------------------------
-- Shared checks
-- ---------------------------------------------------------------------------
-- The supervisor writing must belong to the client's organisation. Raises like the reads:
-- KO403 for an employee, KO404 for a client of another organisation.
create function private.require_supervisor_of_client(p_client_id uuid)
returns public.staff
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  me public.staff := private.caller();
begin
  if me.role <> 'supervisor' then
    raise exception 'only supervisors can change client records' using errcode = 'KO403';
  end if;
  if not exists (
    select 1 from public.clients c where c.id = p_client_id and c.org_id = me.org_id
  ) then
    raise exception 'client not found' using errcode = 'KO404';
  end if;
  return me;
end;
$$;

-- ---------------------------------------------------------------------------
-- Hoitosuunnitelma: versioned, append-only
-- ---------------------------------------------------------------------------
-- sections: [{ "area": "nutrition", "need": "...", "actions": "..." }], one per area at most.
create function private.valid_care_plan_sections(p_sections jsonb)
returns boolean
language sql
immutable
set search_path = ''
as $$
  select case
    when p_sections is null or jsonb_typeof(p_sections) <> 'array' then false
    when jsonb_array_length(p_sections) > 6 then false
    else not exists (
           select 1
             from jsonb_array_elements(p_sections) as s(x)
            where jsonb_typeof(s.x) <> 'object'
               or coalesce(s.x->>'area', '') not in
                    ('daily_living', 'nutrition', 'mobility', 'medication', 'health', 'social')
               or length(coalesce(s.x->>'need', '')) > 1000
               or length(coalesce(s.x->>'actions', '')) > 1000
               or btrim(coalesce(s.x->>'need', '') || coalesce(s.x->>'actions', '')) = '')
     and (select count(*) = count(distinct s.x->>'area')
            from jsonb_array_elements(p_sections) as s(x))
  end;
$$;

create table public.care_plans (
  id uuid primary key default gen_random_uuid(),
  org_id uuid not null,
  client_id uuid not null,
  version integer not null check (version > 0),
  goals text not null check (length(btrim(goals)) between 1 and 2000),
  sections jsonb not null check (private.valid_care_plan_sections(sections)),
  review_date date,
  created_by uuid not null,
  created_at timestamptz not null default now(),
  unique (client_id, version),
  foreign key (org_id, client_id) references public.clients (org_id, id),
  foreign key (org_id, created_by) references public.staff (org_id, user_id)
);

-- ---------------------------------------------------------------------------
-- Lääkkeet: a dose is never edited; end the medication and add a new one
-- ---------------------------------------------------------------------------
create table public.medications (
  id uuid primary key default gen_random_uuid(),
  org_id uuid not null,
  client_id uuid not null,
  name text not null check (length(btrim(name)) between 1 and 120),
  strength text check (strength is null or length(btrim(strength)) between 1 and 60),
  dose text not null check (length(btrim(dose)) between 1 and 200),
  -- When a regular medication is given. Empty only for "tarvittaessa" (as needed).
  times text[] not null default '{}'
    check (times <@ array['morning', 'noon', 'evening', 'night']::text[]),
  as_needed boolean not null default false,
  purpose text check (purpose is null or length(btrim(purpose)) between 1 and 200),
  instructions text check (instructions is null or length(btrim(instructions)) between 1 and 500),
  started_on date not null,
  created_by uuid not null,
  created_at timestamptz not null default now(),
  ended_at timestamptz,
  ended_by uuid,
  end_reason text check (end_reason is null or length(btrim(end_reason)) between 1 and 300),
  check (as_needed or cardinality(times) > 0),
  check ((ended_at is null) = (ended_by is null)),
  check ((ended_at is null) = (end_reason is null)),
  foreign key (org_id, client_id) references public.clients (org_id, id),
  foreign key (org_id, created_by) references public.staff (org_id, user_id),
  foreign key (org_id, ended_by) references public.staff (org_id, user_id)
);
create index medications_client_idx on public.medications (client_id) where ended_at is null;

-- ---------------------------------------------------------------------------
-- Riskien arviointi: versioned, append-only
-- ---------------------------------------------------------------------------
-- items: [{ "category": "falls", "level": "high", "measures": "..." }], one per category.
-- A medium or high risk always says what is done about it.
create function private.valid_risk_items(p_items jsonb)
returns boolean
language sql
immutable
set search_path = ''
as $$
  select case
    when p_items is null or jsonb_typeof(p_items) <> 'array' then false
    when jsonb_array_length(p_items) not between 1 and 8 then false
    else not exists (
           select 1
             from jsonb_array_elements(p_items) as s(x)
            where jsonb_typeof(s.x) <> 'object'
               or coalesce(s.x->>'category', '') not in
                    ('falls', 'pressure_ulcer', 'nutrition', 'medication', 'cognition',
                     'home_safety', 'staff_safety', 'infection')
               or coalesce(s.x->>'level', '') not in ('low', 'medium', 'high')
               or length(coalesce(s.x->>'measures', '')) > 1000
               or (s.x->>'level' in ('medium', 'high')
                   and btrim(coalesce(s.x->>'measures', '')) = ''))
     and (select count(*) = count(distinct s.x->>'category')
            from jsonb_array_elements(p_items) as s(x))
  end;
$$;

create table public.risk_assessments (
  id uuid primary key default gen_random_uuid(),
  org_id uuid not null,
  client_id uuid not null,
  version integer not null check (version > 0),
  items jsonb not null check (private.valid_risk_items(items)),
  summary text check (summary is null or length(btrim(summary)) between 1 and 1000),
  next_review date,
  assessed_by uuid not null,
  created_at timestamptz not null default now(),
  unique (client_id, version),
  foreign key (org_id, client_id) references public.clients (org_id, id),
  foreign key (org_id, assessed_by) references public.staff (org_id, user_id)
);

-- ---------------------------------------------------------------------------
-- Liitetiedostot: metadata here, the file in storage at <client_id>/<id>
-- ---------------------------------------------------------------------------
create table public.client_attachments (
  -- Chosen by the uploader before the upload, because it is also the file's name in storage.
  id uuid primary key,
  org_id uuid not null,
  client_id uuid not null,
  title text not null check (length(btrim(title)) between 1 and 120),
  file_name text not null check (length(btrim(file_name)) between 1 and 200),
  mime_type text not null check (mime_type in ('application/pdf', 'image/jpeg', 'image/png')),
  size_bytes bigint not null check (size_bytes between 1 and 10485760),
  uploaded_by uuid not null,
  created_at timestamptz not null default now(),
  archived_at timestamptz,
  archived_by uuid,
  check ((archived_at is null) = (archived_by is null)),
  foreign key (org_id, client_id) references public.clients (org_id, id),
  foreign key (org_id, uploaded_by) references public.staff (org_id, user_id),
  foreign key (org_id, archived_by) references public.staff (org_id, user_id)
);
create index client_attachments_client_idx on public.client_attachments (client_id, created_at desc);

-- ---------------------------------------------------------------------------
-- No direct access to any of them, and nothing is edited in place
-- ---------------------------------------------------------------------------
alter table public.care_plans enable row level security;
alter table public.medications enable row level security;
alter table public.risk_assessments enable row level security;
alter table public.client_attachments enable row level security;

create policy care_plans_deny_all on public.care_plans
  as restrictive for all to public using (false) with check (false);
create policy medications_deny_all on public.medications
  as restrictive for all to public using (false) with check (false);
create policy risk_assessments_deny_all on public.risk_assessments
  as restrictive for all to public using (false) with check (false);
create policy client_attachments_deny_all on public.client_attachments
  as restrictive for all to public using (false) with check (false);

grant all on public.care_plans to service_role;
grant all on public.medications to service_role;
grant all on public.risk_assessments to service_role;
grant all on public.client_attachments to service_role;

-- Care plans and risk assessments are append-only for every role.
create trigger care_plans_immutable
  before update or delete on public.care_plans
  for each row execute function private.raise_immutable();
create trigger care_plans_no_truncate
  before truncate on public.care_plans
  for each statement execute function private.raise_immutable();
create trigger risk_assessments_immutable
  before update or delete on public.risk_assessments
  for each row execute function private.raise_immutable();
create trigger risk_assessments_no_truncate
  before truncate on public.risk_assessments
  for each statement execute function private.raise_immutable();

-- A medication may only be ended, once.
create function private.medications_guard()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if tg_op = 'DELETE' then
    raise exception 'medications cannot be deleted; end the medication instead'
      using errcode = 'KO405';
  end if;
  if (new.id, new.org_id, new.client_id, new.name, new.strength, new.dose, new.times,
      new.as_needed, new.purpose, new.instructions, new.started_on, new.created_by,
      new.created_at)
       is distinct from
     (old.id, old.org_id, old.client_id, old.name, old.strength, old.dose, old.times,
      old.as_needed, old.purpose, old.instructions, old.started_on, old.created_by,
      old.created_at)
     or old.ended_at is not null then
    raise exception 'a medication cannot be changed, only ended once; add a new one for a new dose'
      using errcode = 'KO405';
  end if;
  return new;
end;
$$;

create trigger medications_guard
  before update or delete on public.medications
  for each row execute function private.medications_guard();
create trigger medications_no_truncate
  before truncate on public.medications
  for each statement execute function private.raise_immutable();

-- An attachment may only be archived, once.
create function private.client_attachments_guard()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if tg_op = 'DELETE' then
    raise exception 'attachments cannot be deleted; archive the attachment instead'
      using errcode = 'KO405';
  end if;
  if (new.id, new.org_id, new.client_id, new.title, new.file_name, new.mime_type,
      new.size_bytes, new.uploaded_by, new.created_at)
       is distinct from
     (old.id, old.org_id, old.client_id, old.title, old.file_name, old.mime_type,
      old.size_bytes, old.uploaded_by, old.created_at)
     or old.archived_at is not null then
    raise exception 'an attachment cannot be changed, only archived once'
      using errcode = 'KO405';
  end if;
  return new;
end;
$$;

create trigger client_attachments_guard
  before update or delete on public.client_attachments
  for each row execute function private.client_attachments_guard();
create trigger client_attachments_no_truncate
  before truncate on public.client_attachments
  for each statement execute function private.raise_immutable();

-- ---------------------------------------------------------------------------
-- Hoitosuunnitelma: read the current version, save a new one
-- ---------------------------------------------------------------------------
create function public.get_client_care_plan(p_client_id uuid)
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

  select jsonb_build_object(
           'id', p.id,
           'version', p.version,
           'goals', p.goals,
           'sections', p.sections,
           'review_date', p.review_date,
           'created_by_name', s.full_name,
           'created_at', p.created_at)
    into v_result
    from public.care_plans p
    join public.staff s on s.user_id = p.created_by
   where p.client_id = p_client_id
     and p.org_id = me.org_id
   order by p.version desc
   limit 1;

  insert into public.access_log (org_id, user_id, client_id, action)
  values (me.org_id, me.user_id, p_client_id, 'view_care_plan');

  -- null when the client has no care plan yet
  return v_result;
end;
$$;

create function public.save_care_plan(
  p_client_id uuid,
  p_goals text,
  p_sections jsonb,
  p_review_date date default null
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  me public.staff := private.require_supervisor_of_client(p_client_id);
  v_goals text := btrim(coalesce(p_goals, ''));
  v_sections jsonb;
  v_version integer;
  v_id uuid;
begin
  if v_goals = '' or length(v_goals) > 2000 then
    raise exception 'goals are 1 to 2000 characters' using errcode = 'KO422';
  end if;
  -- Two separate checks: jsonb_array_elements() fails on anything but an array.
  if jsonb_typeof(coalesce(p_sections, '[]'::jsonb)) <> 'array' then
    raise exception 'sections must be an array of objects' using errcode = 'KO422';
  end if;
  if exists (select 1 from jsonb_array_elements(coalesce(p_sections, '[]'::jsonb)) as s(x)
              where jsonb_typeof(s.x) <> 'object') then
    raise exception 'sections must be an array of objects' using errcode = 'KO422';
  end if;
  if p_review_date is not null and p_review_date < private.today() then
    raise exception 'the review date cannot be in the past' using errcode = 'KO422';
  end if;

  -- Trim the texts, leave out empty areas and keep a fixed order.
  select coalesce(
           jsonb_agg(
             jsonb_build_object(
               'area', s.x->>'area',
               'need', btrim(coalesce(s.x->>'need', '')),
               'actions', btrim(coalesce(s.x->>'actions', '')))
             order by array_position(
               array['daily_living', 'nutrition', 'mobility', 'medication', 'health', 'social'],
               s.x->>'area')),
           '[]'::jsonb)
    into v_sections
    from jsonb_array_elements(coalesce(p_sections, '[]'::jsonb)) as s(x)
   where btrim(coalesce(s.x->>'need', '') || coalesce(s.x->>'actions', '')) <> '';

  if not private.valid_care_plan_sections(v_sections) then
    raise exception 'invalid care plan sections' using errcode = 'KO422';
  end if;

  -- One save at a time per client, so two supervisors cannot both write version n+1.
  perform 1 from public.clients where id = p_client_id for update;
  select coalesce(max(version), 0) + 1 into v_version
    from public.care_plans where client_id = p_client_id;

  insert into public.care_plans (org_id, client_id, version, goals, sections, review_date, created_by)
  values (me.org_id, p_client_id, v_version, v_goals, v_sections, p_review_date, me.user_id)
  returning id into v_id;

  return jsonb_build_object('id', v_id, 'version', v_version);
end;
$$;

-- ---------------------------------------------------------------------------
-- Lääkkeet: read the current list, add, end
-- ---------------------------------------------------------------------------
create function public.get_client_medications(p_client_id uuid)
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
               'id', m.id,
               'name', m.name,
               'strength', m.strength,
               'dose', m.dose,
               'times', to_jsonb(m.times),
               'as_needed', m.as_needed,
               'purpose', m.purpose,
               'instructions', m.instructions,
               'started_on', m.started_on,
               'created_by_name', s.full_name)
             order by m.as_needed, lower(m.name), m.created_at),
           '[]'::jsonb)
    into v_result
    from public.medications m
    join public.staff s on s.user_id = m.created_by
   where m.client_id = p_client_id
     and m.org_id = me.org_id
     and m.ended_at is null;

  insert into public.access_log (org_id, user_id, client_id, action)
  values (me.org_id, me.user_id, p_client_id, 'view_medications');

  return v_result;
end;
$$;

create function public.add_medication(
  p_client_id uuid,
  p_name text,
  p_dose text,
  p_times text[] default '{}',
  p_as_needed boolean default false,
  p_strength text default null,
  p_purpose text default null,
  p_instructions text default null,
  p_started_on date default null
)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  me public.staff := private.require_supervisor_of_client(p_client_id);
  v_name text := btrim(coalesce(p_name, ''));
  v_dose text := btrim(coalesce(p_dose, ''));
  v_strength text := nullif(btrim(coalesce(p_strength, '')), '');
  v_purpose text := nullif(btrim(coalesce(p_purpose, '')), '');
  v_instructions text := nullif(btrim(coalesce(p_instructions, '')), '');
  v_times text[];
  v_id uuid;
begin
  -- Keep the times in the order of the day, without duplicates.
  select coalesce(array_agg(t order by array_position(
           array['morning', 'noon', 'evening', 'night'], t)), '{}')
    into v_times
    from (select distinct unnest(coalesce(p_times, '{}')) as t) x;

  if v_name = '' or length(v_name) > 120
     or v_dose = '' or length(v_dose) > 200
     or length(coalesce(v_strength, '')) > 60
     or length(coalesce(v_purpose, '')) > 200
     or length(coalesce(v_instructions, '')) > 500
     or not (v_times <@ array['morning', 'noon', 'evening', 'night'])
     or (not coalesce(p_as_needed, false) and cardinality(v_times) = 0) then
    raise exception 'invalid medication' using errcode = 'KO422';
  end if;

  insert into public.medications (
    org_id, client_id, name, strength, dose, times, as_needed, purpose, instructions,
    started_on, created_by)
  values (
    me.org_id, p_client_id, v_name, v_strength, v_dose, v_times, coalesce(p_as_needed, false),
    v_purpose, v_instructions, coalesce(p_started_on, private.today()), me.user_id)
  returning id into v_id;
  return v_id;
end;
$$;

create function public.end_medication(p_medication_id uuid, p_reason text)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  me public.staff := private.caller();
  v_reason text := btrim(coalesce(p_reason, ''));
begin
  if me.role <> 'supervisor' then
    raise exception 'only supervisors can end medications' using errcode = 'KO403';
  end if;
  if v_reason = '' or length(v_reason) > 300 then
    raise exception 'a reason of 1 to 300 characters is required' using errcode = 'KO422';
  end if;

  update public.medications
     set ended_at = now(), ended_by = me.user_id, end_reason = v_reason
   where id = p_medication_id
     and org_id = me.org_id
     and ended_at is null;
  if not found then
    raise exception 'medication not found' using errcode = 'KO404';
  end if;
end;
$$;

-- ---------------------------------------------------------------------------
-- Riskien arviointi: read the latest assessment, save a new one
-- ---------------------------------------------------------------------------
create function public.get_client_risks(p_client_id uuid)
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

  select jsonb_build_object(
           'id', r.id,
           'version', r.version,
           'items', r.items,
           'summary', r.summary,
           'next_review', r.next_review,
           'assessed_by_name', s.full_name,
           'assessed_at', r.created_at)
    into v_result
    from public.risk_assessments r
    join public.staff s on s.user_id = r.assessed_by
   where r.client_id = p_client_id
     and r.org_id = me.org_id
   order by r.version desc
   limit 1;

  insert into public.access_log (org_id, user_id, client_id, action)
  values (me.org_id, me.user_id, p_client_id, 'view_risks');

  -- null when the client has not been assessed yet
  return v_result;
end;
$$;

create function public.save_risk_assessment(
  p_client_id uuid,
  p_items jsonb,
  p_summary text default null,
  p_next_review date default null
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  me public.staff := private.require_supervisor_of_client(p_client_id);
  v_summary text := nullif(btrim(coalesce(p_summary, '')), '');
  v_items jsonb;
  v_version integer;
  v_id uuid;
begin
  if jsonb_typeof(coalesce(p_items, 'null'::jsonb)) <> 'array' then
    raise exception 'items must be an array of objects' using errcode = 'KO422';
  end if;
  if exists (select 1 from jsonb_array_elements(p_items) as s(x)
              where jsonb_typeof(s.x) <> 'object') then
    raise exception 'items must be an array of objects' using errcode = 'KO422';
  end if;
  if length(coalesce(v_summary, '')) > 1000 then
    raise exception 'the summary is at most 1000 characters' using errcode = 'KO422';
  end if;
  if p_next_review is not null and p_next_review < private.today() then
    raise exception 'the next review cannot be in the past' using errcode = 'KO422';
  end if;

  -- Trim the texts and keep a fixed order: the highest risks first.
  select coalesce(
           jsonb_agg(
             jsonb_build_object(
               'category', s.x->>'category',
               'level', s.x->>'level',
               'measures', btrim(coalesce(s.x->>'measures', '')))
             order by array_position(array['high', 'medium', 'low'], s.x->>'level'),
                      array_position(
                        array['falls', 'pressure_ulcer', 'nutrition', 'medication', 'cognition',
                              'home_safety', 'staff_safety', 'infection'],
                        s.x->>'category')),
           '[]'::jsonb)
    into v_items
    from jsonb_array_elements(p_items) as s(x);

  if not private.valid_risk_items(v_items) then
    raise exception 'invalid risk assessment' using errcode = 'KO422';
  end if;

  perform 1 from public.clients where id = p_client_id for update;
  select coalesce(max(version), 0) + 1 into v_version
    from public.risk_assessments where client_id = p_client_id;

  insert into public.risk_assessments (
    org_id, client_id, version, items, summary, next_review, assessed_by)
  values (me.org_id, p_client_id, v_version, v_items, v_summary, p_next_review, me.user_id)
  returning id into v_id;

  return jsonb_build_object('id', v_id, 'version', v_version);
end;
$$;

-- ---------------------------------------------------------------------------
-- Liitetiedostot
-- ---------------------------------------------------------------------------
create function public.get_client_attachments(p_client_id uuid)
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
               'id', a.id,
               'title', a.title,
               'file_name', a.file_name,
               'mime_type', a.mime_type,
               'size_bytes', a.size_bytes,
               'uploaded_by_name', s.full_name,
               'created_at', a.created_at)
             order by a.created_at desc),
           '[]'::jsonb)
    into v_result
    from public.client_attachments a
    join public.staff s on s.user_id = a.uploaded_by
   where a.client_id = p_client_id
     and a.org_id = me.org_id
     and a.archived_at is null;

  insert into public.access_log (org_id, user_id, client_id, action)
  values (me.org_id, me.user_id, p_client_id, 'view_attachments');

  return v_result;
end;
$$;

-- Registers a file that the supervisor has just uploaded to <client_id>/<attachment_id>.
-- The type and size come from storage, not from the caller.
create function public.add_client_attachment(
  p_attachment_id uuid,
  p_client_id uuid,
  p_title text,
  p_file_name text
)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  me public.staff := private.require_supervisor_of_client(p_client_id);
  v_title text := btrim(coalesce(p_title, ''));
  -- Only the last part of a path, in case a browser sends one.
  v_file_name text := btrim(regexp_replace(coalesce(p_file_name, ''), '^.*[\\/]', ''));
  v_mime text;
  v_size bigint;
begin
  if v_title = '' or length(v_title) > 120 or v_file_name = '' or length(v_file_name) > 200 then
    raise exception 'a title of 1 to 120 and a file name of 1 to 200 characters are required'
      using errcode = 'KO422';
  end if;

  select o.metadata->>'mimetype', (o.metadata->>'size')::bigint
    into v_mime, v_size
    from storage.objects o
   where o.bucket_id = 'client-attachments'
     and o.name = p_client_id::text || '/' || p_attachment_id::text;
  if not found then
    raise exception 'upload the file first' using errcode = 'KO422';
  end if;
  if v_mime is null or v_mime not in ('application/pdf', 'image/jpeg', 'image/png')
     or v_size is null or v_size not between 1 and 10485760 then
    raise exception 'only PDF, JPEG and PNG files up to 10 MB' using errcode = 'KO422';
  end if;
  if exists (select 1 from public.client_attachments where id = p_attachment_id) then
    raise exception 'the attachment is already registered' using errcode = 'KO409';
  end if;

  insert into public.client_attachments (
    id, org_id, client_id, title, file_name, mime_type, size_bytes, uploaded_by)
  values (
    p_attachment_id, me.org_id, p_client_id, v_title, v_file_name, v_mime, v_size, me.user_id);
  return p_attachment_id;
end;
$$;

-- Opening one file: access check and log here, the signed URL in the attachment-url function.
create function public.open_client_attachment(p_attachment_id uuid)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  me public.staff := private.caller();
  a public.client_attachments;
begin
  select * into a
    from public.client_attachments
   where id = p_attachment_id
     and org_id = me.org_id
     and archived_at is null;
  if not found or not private.can_view_client(a.client_id) then
    raise exception 'attachment not found' using errcode = 'KO404';
  end if;

  insert into public.access_log (org_id, user_id, client_id, action)
  values (me.org_id, me.user_id, a.client_id, 'open_attachment');

  return jsonb_build_object(
    'object_path', a.client_id::text || '/' || a.id::text,
    'file_name', a.file_name,
    'mime_type', a.mime_type);
end;
$$;

create function public.archive_client_attachment(p_attachment_id uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  me public.staff := private.caller();
begin
  if me.role <> 'supervisor' then
    raise exception 'only supervisors can archive attachments' using errcode = 'KO403';
  end if;

  update public.client_attachments
     set archived_at = now(), archived_by = me.user_id
   where id = p_attachment_id
     and org_id = me.org_id
     and archived_at is null;
  if not found then
    raise exception 'attachment not found' using errcode = 'KO404';
  end if;
end;
$$;

-- ---------------------------------------------------------------------------
-- The storage bucket: supervisors upload, nobody reads directly
-- ---------------------------------------------------------------------------
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('client-attachments', 'client-attachments', false, 10485760,
        array['application/pdf', 'image/jpeg', 'image/png'])
on conflict (id) do nothing;

-- <client_id>/<attachment_id>, where the caller is a supervisor of that client's organisation.
create function private.can_upload_client_attachment(p_name text)
returns boolean
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_parts text[] := string_to_array(coalesce(p_name, ''), '/');
  v_uuid text := '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$';
begin
  if cardinality(v_parts) <> 2 or v_parts[1] !~ v_uuid or v_parts[2] !~ v_uuid then
    return false;
  end if;
  return exists (
    select 1
      from public.clients c
      join public.staff s on s.org_id = c.org_id
     where c.id = v_parts[1]::uuid
       and s.user_id = (select auth.uid())
       and s.is_active
       and s.role = 'supervisor');
end;
$$;

grant execute on function private.can_upload_client_attachment(text) to authenticated;

-- INSERT only. With no SELECT, UPDATE or DELETE policy nobody can read, overwrite or
-- delete a file through the storage API; reads go through the attachment-url function.
create policy client_attachments_upload on storage.objects
  for insert to authenticated
  with check (
    bucket_id = 'client-attachments'
    and private.can_upload_client_attachment(name)
  );

-- ---------------------------------------------------------------------------
-- Grants
-- ---------------------------------------------------------------------------
revoke all on function public.get_client_care_plan(uuid) from public, anon;
revoke all on function public.save_care_plan(uuid, text, jsonb, date) from public, anon;
revoke all on function public.get_client_medications(uuid) from public, anon;
revoke all on function public.add_medication(uuid, text, text, text[], boolean, text, text, text, date) from public, anon;
revoke all on function public.end_medication(uuid, text) from public, anon;
revoke all on function public.get_client_risks(uuid) from public, anon;
revoke all on function public.save_risk_assessment(uuid, jsonb, text, date) from public, anon;
revoke all on function public.get_client_attachments(uuid) from public, anon;
revoke all on function public.add_client_attachment(uuid, uuid, text, text) from public, anon;
revoke all on function public.open_client_attachment(uuid) from public, anon;
revoke all on function public.archive_client_attachment(uuid) from public, anon;

grant execute on function public.get_client_care_plan(uuid) to authenticated, service_role;
grant execute on function public.save_care_plan(uuid, text, jsonb, date) to authenticated, service_role;
grant execute on function public.get_client_medications(uuid) to authenticated, service_role;
grant execute on function public.add_medication(uuid, text, text, text[], boolean, text, text, text, date) to authenticated, service_role;
grant execute on function public.end_medication(uuid, text) to authenticated, service_role;
grant execute on function public.get_client_risks(uuid) to authenticated, service_role;
grant execute on function public.save_risk_assessment(uuid, jsonb, text, date) to authenticated, service_role;
grant execute on function public.get_client_attachments(uuid) to authenticated, service_role;
grant execute on function public.add_client_attachment(uuid, uuid, text, text) to authenticated, service_role;
grant execute on function public.open_client_attachment(uuid) to authenticated, service_role;
grant execute on function public.archive_client_attachment(uuid) to authenticated, service_role;
