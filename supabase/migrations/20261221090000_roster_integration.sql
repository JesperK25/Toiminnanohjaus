-- Kotiohjaus · 11 roster integration: shifts from a workforce-scheduling system
--
-- An organisation can take its shifts from an external workforce-scheduling system
-- ("työvuorojärjestelmä") instead of entering them by hand. The provider in this project is
-- DemoShift, a FICTIONAL system that runs as a local mock (scripts/lib/mock-roster-server.cjs).
-- It has the shape of a typical SaaS API: OAuth 2.0 authorization code flow with PKCE, a
-- paginated REST API with rate limits, and HMAC-signed webhooks.
--
-- Data flow
--   provider API page / webhook -> Edge Function -> one service-role RPC = one transaction
--     -> external_employees, external_shifts   a versioned mirror of the provider's data
--     -> public.shifts                         the domain table that the board already reads
--
-- Guarantees, and where each one comes from
--   no duplicates     every provider record is keyed by (connection_id, external_id), and a
--                     webhook event is recorded by its event id in the same transaction that
--                     applies it, so a redelivered event changes nothing
--   no stale writes   a record is applied only when its version is newer than the stored one;
--                     a delete leaves a tombstone so an older update cannot bring it back
--   nothing missed    webhooks are the fast path, and a nightly full sync reconciles. A record
--                     the full sync did not see is removed only after the run has read EVERY
--                     page; a run that fails half-way never removes anything
--   resumable         a page is applied and the run's cursor advanced in ONE transaction, so a
--                     run that dies continues from the last page it saved
--   secrets           OAuth tokens and the webhook signing secret live in Vault. No API role
--                     can read them; only the service-role functions below decrypt them
--
-- Imported shifts are read-only in Kotiohjaus: they are changed in the roster system. When
-- the integration is disconnected they stay, as ordinary manual shifts.

-- ---------------------------------------------------------------------------
-- shifts: where each row came from
-- ---------------------------------------------------------------------------
alter table public.shifts
  add column source text not null default 'manual' check (source in ('manual', 'roster'));

-- The import functions below run as the table owner (SECURITY DEFINER). Anyone calling
-- through the API, a supervisor included, may not change or delete an imported shift.
create function private.shifts_guard_roster()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if old.source = 'roster' and current_user in ('authenticated', 'anon') then
    raise exception 'this shift comes from the roster system; change it there'
      using errcode = 'KO409';
  end if;
  return case when tg_op = 'DELETE' then old else new end;
end;
$$;

create trigger shifts_guard_roster
  before update or delete on public.shifts
  for each row execute function private.shifts_guard_roster();

-- ---------------------------------------------------------------------------
-- Tables
-- ---------------------------------------------------------------------------
create table public.integration_connections (
  id uuid primary key default gen_random_uuid(),
  org_id uuid not null references public.organizations (id),
  provider text not null check (provider in ('demoshift')),
  status text not null default 'active'
    check (status in ('active', 'reauth_required', 'disconnected')),
  external_account_id text not null check (length(external_account_id) between 1 and 200),
  external_account_name text not null,
  scopes text[] not null default '{}',
  -- Vault ids. The secrets are decrypted only inside the service-role functions below.
  token_secret_id uuid,
  webhook_secret_id uuid,
  webhook_subscription_id text,
  connected_by uuid references auth.users (id) on delete set null,
  connected_at timestamptz not null default now(),
  disconnected_by uuid references auth.users (id) on delete set null,
  disconnected_at timestamptz,
  last_success_at timestamptz,
  last_error text,
  consecutive_failures integer not null default 0,
  unique (org_id, id)
);
-- One live connection per organisation and provider, and one organisation per provider account.
create unique index integration_connections_live_org_idx
  on public.integration_connections (org_id, provider) where status <> 'disconnected';
create unique index integration_connections_live_account_idx
  on public.integration_connections (provider, external_account_id) where status <> 'disconnected';

-- OAuth 2.0 state between "Yhdistä" and the callback. Only a hash of the state is stored:
-- the raw value exists only in the user's browser. The PKCE verifier never leaves the server.
create table public.integration_oauth_states (
  state_hash text primary key check (state_hash ~ '^[0-9a-f]{64}$'),
  org_id uuid not null references public.organizations (id),
  user_id uuid not null references auth.users (id) on delete cascade,
  provider text not null check (provider in ('demoshift')),
  code_verifier text not null check (code_verifier ~ '^[A-Za-z0-9._~-]{43,128}$'),
  redirect_uri text not null,
  created_at timestamptz not null default now(),
  expires_at timestamptz not null default now() + interval '10 minutes',
  used_at timestamptz
);

create table public.integration_sync_runs (
  id uuid primary key default gen_random_uuid(),
  org_id uuid not null,
  connection_id uuid not null,
  kind text not null check (kind in ('initial', 'manual', 'nightly')),
  status text not null default 'running' check (status in ('running', 'succeeded', 'failed')),
  -- employees first, then shifts; `cursor` is the provider's cursor for the NEXT page.
  phase text not null default 'employees' check (phase in ('employees', 'shifts', 'done')),
  cursor text,
  window_from date not null,
  window_to date not null,
  started_at timestamptz not null default now(),
  heartbeat_at timestamptz,
  finished_at timestamptz,
  attempts integer not null default 1,
  pages integer not null default 0,
  received integer not null default 0,
  created integer not null default 0,
  updated integer not null default 0,
  removed integer not null default 0,
  unchanged integer not null default 0,
  skipped integer not null default 0,
  retries integer not null default 0,
  rate_limited integer not null default 0,
  error text,
  unique (org_id, id),
  check (window_to >= window_from),
  foreign key (org_id, connection_id)
    references public.integration_connections (org_id, id) on delete cascade
);
create index integration_sync_runs_connection_idx
  on public.integration_sync_runs (connection_id, started_at desc);

create table public.integration_webhook_events (
  id uuid primary key default gen_random_uuid(),
  org_id uuid not null,
  connection_id uuid not null,
  event_id text not null check (length(event_id) between 1 and 200),
  event_type text not null,
  external_id text,
  status text not null default 'received'
    check (status in ('received', 'created', 'updated', 'removed', 'unchanged', 'stale',
                      'unmatched', 'conflict', 'ignored')),
  -- How many times the provider delivered this same event again.
  duplicates integer not null default 0,
  received_at timestamptz not null default now(),
  unique (connection_id, event_id),
  foreign key (org_id, connection_id)
    references public.integration_connections (org_id, id) on delete cascade
);
create index integration_webhook_events_received_idx
  on public.integration_webhook_events (connection_id, received_at desc);

-- The provider's employees. user_id links one to a Kotiohjaus employee: automatically when
-- exactly one active staff member has the same name, otherwise by a supervisor.
-- link_method 'manual' with user_id null means a supervisor removed the link on purpose,
-- so the next sync does not link it again.
create table public.external_employees (
  id uuid primary key default gen_random_uuid(),
  org_id uuid not null,
  connection_id uuid not null,
  external_id text not null check (length(external_id) between 1 and 100),
  display_name text not null,
  is_active boolean not null default true,
  user_id uuid,
  link_method text check (link_method in ('auto', 'manual')),
  last_seen_run_id uuid,
  updated_at timestamptz not null default now(),
  unique (connection_id, external_id),
  unique (connection_id, user_id),
  foreign key (org_id, connection_id)
    references public.integration_connections (org_id, id) on delete cascade,
  foreign key (org_id, user_id)
    references public.staff (org_id, user_id) on delete set null (user_id)
);

-- The provider's shifts. A deleted record stays as a tombstone (deleted = true) with its
-- version, so that an older, late update cannot resurrect it.
create table public.external_shifts (
  id uuid primary key default gen_random_uuid(),
  org_id uuid not null,
  connection_id uuid not null,
  external_id text not null check (length(external_id) between 1 and 100),
  external_employee_id text,
  starts_at timestamptz,
  ends_at timestamptz,
  status text check (status in ('scheduled', 'cancelled')),
  version bigint not null check (version > 0),
  deleted boolean not null default false,
  -- 'provider': the provider said so; 'missing': a complete full sync no longer saw it.
  deleted_reason text check (deleted_reason in ('provider', 'missing')),
  applied_shift_id uuid references public.shifts (id) on delete set null,
  apply_status text not null default 'pending'
    check (apply_status in ('pending', 'applied', 'unmatched', 'conflict', 'removed')),
  last_seen_run_id uuid,
  first_seen_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (connection_id, external_id),
  check (
    deleted
    or (external_employee_id is not null and starts_at is not null and ends_at is not null
        and status is not null and ends_at > starts_at)
  ),
  foreign key (org_id, connection_id)
    references public.integration_connections (org_id, id) on delete cascade
);
create index external_shifts_employee_idx
  on public.external_shifts (connection_id, external_employee_id);
create index external_shifts_window_idx on public.external_shifts (connection_id, starts_at);

-- ---------------------------------------------------------------------------
-- Row level security
-- Supervisors read the integration state of their own organisation. Nobody writes through
-- the API: every change goes through the functions below. Secret ids are not even granted.
-- ---------------------------------------------------------------------------
alter table public.integration_connections enable row level security;
alter table public.integration_oauth_states enable row level security;
alter table public.integration_sync_runs enable row level security;
alter table public.integration_webhook_events enable row level security;
alter table public.external_employees enable row level security;
alter table public.external_shifts enable row level security;

grant all on public.integration_connections to service_role;
grant all on public.integration_oauth_states to service_role;
grant all on public.integration_sync_runs to service_role;
grant all on public.integration_webhook_events to service_role;
grant all on public.external_employees to service_role;
grant all on public.external_shifts to service_role;

grant select (id, org_id, provider, status, external_account_id, external_account_name, scopes,
              connected_by, connected_at, disconnected_by, disconnected_at, last_success_at,
              last_error, consecutive_failures)
  on public.integration_connections to authenticated;
grant select on public.integration_sync_runs to authenticated;
grant select on public.integration_webhook_events to authenticated;
grant select on public.external_employees to authenticated;
grant select on public.external_shifts to authenticated;

create policy integration_connections_select on public.integration_connections
  for select to authenticated
  using (org_id = (select private.current_org_id()) and (select private.is_supervisor()));
create policy integration_sync_runs_select on public.integration_sync_runs
  for select to authenticated
  using (org_id = (select private.current_org_id()) and (select private.is_supervisor()));
create policy integration_webhook_events_select on public.integration_webhook_events
  for select to authenticated
  using (org_id = (select private.current_org_id()) and (select private.is_supervisor()));
create policy external_employees_select on public.external_employees
  for select to authenticated
  using (org_id = (select private.current_org_id()) and (select private.is_supervisor()));
create policy external_shifts_select on public.external_shifts
  for select to authenticated
  using (org_id = (select private.current_org_id()) and (select private.is_supervisor()));
create policy integration_oauth_states_deny on public.integration_oauth_states
  as restrictive for all to public using (false) with check (false);

-- ---------------------------------------------------------------------------
-- Applying provider records (internal)
-- ---------------------------------------------------------------------------

-- Puts one mirrored shift into public.shifts, or takes it out. Returns what happened:
-- created | updated | unchanged | removed | unmatched | conflict.
--   * no linked employee, cancelled or deleted: the shift it had placed is removed
--   * a MANUAL shift already on that employee's day: the roster system is the source of
--     truth, so that row is adopted (one shift per employee per day)
--   * another IMPORTED shift on that day: a conflict; nothing is overwritten
create function private.roster_apply_external_shift(p_id uuid)
returns text
language plpgsql
set search_path = ''
as $$
declare
  x public.external_shifts;
  v_user uuid;
  v_cur public.shifts;
  v_day public.shifts;
  v_target uuid;
  v_action text;
begin
  select * into x from public.external_shifts where id = p_id for update;

  if x.external_employee_id is not null then
    select e.user_id into v_user
      from public.external_employees e
     where e.connection_id = x.connection_id and e.external_id = x.external_employee_id;
  end if;
  if x.applied_shift_id is not null then
    select * into v_cur from public.shifts where id = x.applied_shift_id for update;
  end if;

  if x.deleted or x.status = 'cancelled' or v_user is null then
    if v_cur.id is not null then
      delete from public.shifts where id = v_cur.id;
    end if;
    update public.external_shifts
       set applied_shift_id = null,
           apply_status = case when v_user is null and not x.deleted
                                    and x.status = 'scheduled' then 'unmatched'
                               else 'removed' end
     where id = x.id;
    if v_cur.id is not null then
      return 'removed';
    end if;
    return case when v_user is null and not x.deleted and x.status = 'scheduled'
                then 'unmatched' else 'unchanged' end;
  end if;

  select * into v_day
    from public.shifts
   where user_id = v_user
     and shift_date = (x.starts_at at time zone 'Europe/Helsinki')::date
   for update;

  if v_day.id is not null and v_day.id is distinct from v_cur.id then
    if v_cur.id is not null then
      -- The shift moved away from where it was: that old placement is wrong either way.
      delete from public.shifts where id = v_cur.id;
    end if;
    if v_day.source = 'roster' then
      update public.external_shifts
         set applied_shift_id = null, apply_status = 'conflict'
       where id = x.id;
      return 'conflict';
    end if;
    update public.shifts
       set starts_at = x.starts_at, ends_at = x.ends_at, source = 'roster'
     where id = v_day.id;
    v_target := v_day.id;
    v_action := 'updated';
  elsif v_cur.id is not null then
    if v_cur.user_id = v_user and v_cur.starts_at = x.starts_at and v_cur.ends_at = x.ends_at then
      v_action := 'unchanged';
    else
      update public.shifts
         set user_id = v_user, starts_at = x.starts_at, ends_at = x.ends_at
       where id = v_cur.id;
      v_action := 'updated';
    end if;
    v_target := v_cur.id;
  else
    insert into public.shifts (org_id, user_id, starts_at, ends_at, source)
    values (x.org_id, v_user, x.starts_at, x.ends_at, 'roster')
    returning id into v_target;
    v_action := 'created';
  end if;

  update public.external_shifts
     set applied_shift_id = v_target, apply_status = 'applied'
   where id = x.id;
  return v_action;
end;
$$;

-- Validates one provider shift record and stores it in the mirror if it is newer.
-- Returns stale | unchanged, or what roster_apply_external_shift did.
-- Invalid data raises KO422; the callers decide whether that skips one record or fails.
create function private.roster_upsert_shift(
  p_connection_id uuid,
  p_org_id uuid,
  p jsonb,
  p_run_id uuid
)
returns text
language plpgsql
set search_path = ''
as $$
declare
  v_id text := p ->> 'id';
  v_version bigint;
  v_deleted boolean := coalesce((p ->> 'deleted')::boolean, false);
  v_employee text := p ->> 'employee_id';
  v_starts timestamptz;
  v_ends timestamptz;
  v_status text := p ->> 'status';
  x public.external_shifts;
begin
  if jsonb_typeof(p) is distinct from 'object' then
    raise exception 'shift must be an object' using errcode = 'KO422';
  end if;
  if v_id is null or length(v_id) not between 1 and 100 then
    raise exception 'shift id is missing' using errcode = 'KO422';
  end if;
  v_version := (p ->> 'version')::bigint;
  if v_version is null or v_version < 1 then
    raise exception 'shift % has no valid version', v_id using errcode = 'KO422';
  end if;
  if not v_deleted then
    v_starts := (p ->> 'starts_at')::timestamptz;
    v_ends := (p ->> 'ends_at')::timestamptz;
    if v_employee is null or length(v_employee) not between 1 and 100
       or v_starts is null or v_ends is null or v_ends <= v_starts
       or v_ends - v_starts > interval '16 hours'
       or v_status is null or v_status not in ('scheduled', 'cancelled') then
      raise exception 'shift % is not valid', v_id using errcode = 'KO422';
    end if;
  end if;

  select * into x
    from public.external_shifts
   where connection_id = p_connection_id and external_id = v_id
   for update;

  if x.id is not null then
    if p_run_id is not null then
      update public.external_shifts set last_seen_run_id = p_run_id where id = x.id;
    end if;
    if v_version < x.version then
      return 'stale';
    end if;
    -- The same version again changes nothing, unless a full sync had taken it as gone.
    if v_version = x.version and not (x.deleted and x.deleted_reason = 'missing' and not v_deleted) then
      return 'unchanged';
    end if;
  elsif v_deleted then
    -- A delete for a record we never had: keep the tombstone so an older update cannot
    -- create it later. Nothing to remove.
    insert into public.external_shifts
      (org_id, connection_id, external_id, version, deleted, deleted_reason, apply_status,
       last_seen_run_id)
    values (p_org_id, p_connection_id, v_id, v_version, true, 'provider', 'removed', p_run_id);
    return 'unchanged';
  end if;

  insert into public.external_shifts as e
    (org_id, connection_id, external_id, external_employee_id, starts_at, ends_at, status,
     version, deleted, deleted_reason, last_seen_run_id)
  values
    (p_org_id, p_connection_id, v_id, v_employee, v_starts, v_ends, v_status,
     v_version, v_deleted, case when v_deleted then 'provider' end, p_run_id)
  on conflict (connection_id, external_id) do update
     set external_employee_id = coalesce(excluded.external_employee_id, e.external_employee_id),
         starts_at = coalesce(excluded.starts_at, e.starts_at),
         ends_at = coalesce(excluded.ends_at, e.ends_at),
         status = coalesce(excluded.status, e.status),
         version = excluded.version,
         deleted = excluded.deleted,
         deleted_reason = excluded.deleted_reason,
         last_seen_run_id = coalesce(excluded.last_seen_run_id, e.last_seen_run_id),
         updated_at = now()
  returning * into x;

  return private.roster_apply_external_shift(x.id);
end;
$$;

-- Re-applies every mirrored shift of one provider employee, after its link changed.
create function private.roster_reapply_employee(p_connection_id uuid, p_external_id text)
returns void
language plpgsql
set search_path = ''
as $$
declare
  v_id uuid;
begin
  for v_id in
    select id from public.external_shifts
     where connection_id = p_connection_id and external_employee_id = p_external_id
     order by starts_at
  loop
    perform private.roster_apply_external_shift(v_id);
  end loop;
end;
$$;

-- Links provider employees that have no link yet to the only ACTIVE staff member of the
-- organisation with the same name (case and surrounding spaces ignored). An ambiguous name
-- is left for a supervisor. Returns how many were linked.
create function private.roster_auto_link(p_connection_id uuid)
returns integer
language plpgsql
set search_path = ''
as $$
declare
  e record;
  v_user uuid;
  v_count integer := 0;
begin
  for e in
    select ee.id, ee.org_id, ee.external_id, ee.display_name
      from public.external_employees ee
     where ee.connection_id = p_connection_id and ee.user_id is null and ee.link_method is null
  loop
    select min(s.user_id::text)::uuid into v_user
      from public.staff s
     where s.org_id = e.org_id
       and s.is_active
       and lower(btrim(s.full_name)) = lower(btrim(e.display_name))
       and not exists (
         select 1 from public.external_employees taken
          where taken.connection_id = p_connection_id and taken.user_id = s.user_id)
    having count(*) = 1;

    if v_user is not null then
      update public.external_employees
         set user_id = v_user, link_method = 'auto', updated_at = now()
       where id = e.id;
      perform private.roster_reapply_employee(p_connection_id, e.external_id);
      v_count := v_count + 1;
    end if;
  end loop;
  return v_count;
end;
$$;

-- The live connection of the caller's organisation, for a supervisor. KO403 / KO404.
create function private.roster_connection_of_caller()
returns public.integration_connections
language plpgsql
stable
set search_path = ''
as $$
declare
  me public.staff := private.caller();
  c public.integration_connections;
begin
  if me.role <> 'supervisor' then
    raise exception 'only supervisors manage integrations' using errcode = 'KO403';
  end if;
  select * into c
    from public.integration_connections
   where org_id = me.org_id and status <> 'disconnected';
  if c.id is null then
    raise exception 'no roster integration' using errcode = 'KO404';
  end if;
  return c;
end;
$$;

-- ---------------------------------------------------------------------------
-- RPCs for supervisors (through the roster-oauth Edge Function or the web page)
-- ---------------------------------------------------------------------------

-- Step 1 of OAuth: remember the state (hashed) and the PKCE verifier for 10 minutes.
create function public.begin_roster_oauth(
  p_state_hash text,
  p_code_verifier text,
  p_redirect_uri text
)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  me public.staff := private.caller();
begin
  if me.role <> 'supervisor' then
    raise exception 'only supervisors manage integrations' using errcode = 'KO403';
  end if;
  if exists (select 1 from public.integration_connections
              where org_id = me.org_id and provider = 'demoshift' and status <> 'disconnected') then
    raise exception 'the roster integration is already connected' using errcode = 'KO409';
  end if;

  delete from public.integration_oauth_states
   where user_id = me.user_id and (used_at is not null or expires_at < now());
  insert into public.integration_oauth_states
    (state_hash, org_id, user_id, provider, code_verifier, redirect_uri)
  values (p_state_hash, me.org_id, me.user_id, 'demoshift', p_code_verifier, p_redirect_uri);
end;
$$;

-- Step 2 of OAuth, in the callback: the state must belong to THIS user, be unused and fresh.
-- It is used up here, before the code exchange, so it can never be replayed.
create function public.claim_roster_oauth_state(p_state_hash text)
returns table (org_id uuid, code_verifier text, redirect_uri text)
language plpgsql
security definer
set search_path = ''
as $$
declare
  me public.staff := private.caller();
  s public.integration_oauth_states;
begin
  if me.role <> 'supervisor' then
    raise exception 'only supervisors manage integrations' using errcode = 'KO403';
  end if;
  select * into s from public.integration_oauth_states where state_hash = p_state_hash for update;
  -- Someone else's state looks exactly like an unknown one.
  if s.state_hash is null or s.user_id <> me.user_id or s.org_id <> me.org_id then
    raise exception 'unknown OAuth state' using errcode = 'KO404';
  end if;
  if s.used_at is not null then
    raise exception 'this OAuth state was already used' using errcode = 'KO409';
  end if;
  if s.expires_at < now() then
    raise exception 'the OAuth state has expired' using errcode = 'KO422';
  end if;

  update public.integration_oauth_states set used_at = now() where state_hash = s.state_hash;
  return query select s.org_id, s.code_verifier, s.redirect_uri;
end;
$$;

-- "Synkronoi nyt". Starts the roster-sync Edge Function through pg_net.
create function public.request_roster_sync()
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  c public.integration_connections := private.roster_connection_of_caller();
begin
  if c.status <> 'active' then
    raise exception 'the roster integration must be connected again' using errcode = 'KO409';
  end if;
  if exists (select 1 from public.integration_sync_runs
              where connection_id = c.id and status = 'running'
                and heartbeat_at > now() - interval '2 minutes') then
    raise exception 'a sync is already running' using errcode = 'KO409';
  end if;
  perform private.call_edge_function(
    'roster-sync', jsonb_build_object('connection_id', c.id, 'kind', 'manual'));
end;
$$;

-- Links a provider employee to a staff member (p_user_id) or removes the link (null).
-- The employee's shifts are applied, moved or removed straight away.
create function public.link_roster_employee(p_external_employee_id uuid, p_user_id uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  c public.integration_connections := private.roster_connection_of_caller();
  e public.external_employees;
begin
  select * into e
    from public.external_employees
   where id = p_external_employee_id and connection_id = c.id
   for update;
  if e.id is null then
    raise exception 'employee not found' using errcode = 'KO404';
  end if;
  if p_user_id is not null then
    if not exists (select 1 from public.staff where user_id = p_user_id and org_id = c.org_id) then
      raise exception 'staff member not found' using errcode = 'KO404';
    end if;
    if exists (select 1 from public.external_employees
                where connection_id = c.id and user_id = p_user_id and id <> e.id) then
      raise exception 'that staff member is already linked to another roster employee'
        using errcode = 'KO409';
    end if;
  end if;

  update public.external_employees
     set user_id = p_user_id, link_method = 'manual', updated_at = now()
   where id = e.id;
  perform private.roster_reapply_employee(c.id, e.external_id);
end;
$$;

-- ---------------------------------------------------------------------------
-- RPCs for the Edge Functions only (service role)
-- ---------------------------------------------------------------------------

-- Stores a new connection after a successful code exchange. The tokens and the webhook
-- secret go into Vault; the table keeps only their ids. Starts the first sync.
create function public.roster_save_connection(
  p_org_id uuid,
  p_user_id uuid,
  p_account_id text,
  p_account_name text,
  p_scopes text[],
  p_tokens jsonb,
  p_webhook_subscription_id text,
  p_webhook_secret text
)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_id uuid := gen_random_uuid();
  v_token_secret uuid;
  v_webhook_secret uuid;
begin
  if not exists (select 1 from public.staff
                  where user_id = p_user_id and org_id = p_org_id
                    and role = 'supervisor' and is_active) then
    raise exception 'only supervisors manage integrations' using errcode = 'KO403';
  end if;
  if jsonb_typeof(p_tokens -> 'access_token') is distinct from 'string'
     or jsonb_typeof(p_tokens -> 'refresh_token') is distinct from 'string'
     or (p_tokens ->> 'expires_at')::timestamptz is null
     or coalesce(p_webhook_secret, '') = '' then
    raise exception 'tokens or webhook secret missing' using errcode = 'KO422';
  end if;
  if exists (select 1 from public.integration_connections
              where status <> 'disconnected' and provider = 'demoshift'
                and (org_id = p_org_id or external_account_id = p_account_id)) then
    raise exception 'this organisation or provider account is already connected'
      using errcode = 'KO409';
  end if;

  v_token_secret := vault.create_secret(
    p_tokens::text, 'integration/' || v_id || '/tokens', 'DemoShift OAuth tokens');
  v_webhook_secret := vault.create_secret(
    p_webhook_secret, 'integration/' || v_id || '/webhook', 'DemoShift webhook signing secret');

  insert into public.integration_connections
    (id, org_id, provider, external_account_id, external_account_name, scopes,
     token_secret_id, webhook_secret_id, webhook_subscription_id, connected_by)
  values
    (v_id, p_org_id, 'demoshift', p_account_id, p_account_name, coalesce(p_scopes, '{}'),
     v_token_secret, v_webhook_secret, p_webhook_subscription_id, p_user_id);

  -- Sent by pg_net after this transaction commits.
  perform private.call_edge_function(
    'roster-sync', jsonb_build_object('connection_id', v_id, 'kind', 'initial'));
  return v_id;
end;
$$;

-- Tokens and webhook data for one connection, decrypted.
create function public.roster_get_credentials(p_connection_id uuid)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  c public.integration_connections;
  v_tokens text;
begin
  select * into c from public.integration_connections where id = p_connection_id;
  if c.id is null or c.status = 'disconnected' then
    raise exception 'no such connection' using errcode = 'KO404';
  end if;
  select decrypted_secret into v_tokens from vault.decrypted_secrets where id = c.token_secret_id;
  return jsonb_build_object(
    'connection_id', c.id,
    'org_id', c.org_id,
    'status', c.status,
    'tokens', coalesce(v_tokens::jsonb, '{}'::jsonb),
    'webhook_subscription_id', c.webhook_subscription_id);
end;
$$;

-- Stores refreshed tokens. Refresh tokens rotate, so the new pair must be saved at once.
create function public.roster_store_tokens(p_connection_id uuid, p_tokens jsonb)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  c public.integration_connections;
begin
  select * into c from public.integration_connections where id = p_connection_id for update;
  if c.id is null or c.status = 'disconnected' then
    raise exception 'no such connection' using errcode = 'KO404';
  end if;
  if jsonb_typeof(p_tokens -> 'access_token') is distinct from 'string'
     or jsonb_typeof(p_tokens -> 'refresh_token') is distinct from 'string'
     or (p_tokens ->> 'expires_at')::timestamptz is null then
    raise exception 'tokens missing' using errcode = 'KO422';
  end if;
  perform vault.update_secret(c.token_secret_id, p_tokens::text);
end;
$$;

-- The refresh token was refused: a supervisor has to connect again.
create function public.roster_mark_reauth_required(p_connection_id uuid, p_error text)
returns void
language sql
security definer
set search_path = ''
as $$
  update public.integration_connections
     set status = 'reauth_required', last_error = left(p_error, 500)
   where id = p_connection_id and status = 'active';
$$;

-- Webhook: the connection and its signing secret by the provider's account id.
create function public.roster_webhook_secret(p_account_id text)
returns table (connection_id uuid, secret text)
language sql
stable
security definer
set search_path = ''
as $$
  select c.id, s.decrypted_secret
    from public.integration_connections c
    join vault.decrypted_secrets s on s.id = c.webhook_secret_id
   where c.provider = 'demoshift'
     and c.external_account_id = p_account_id
     and c.status <> 'disconnected';
$$;

-- Webhook: records the event and applies it in ONE transaction. A redelivered event id
-- only bumps `duplicates`. If applying fails, nothing is recorded and the provider retries.
create function public.roster_apply_webhook_event(
  p_connection_id uuid,
  p_event_id text,
  p_event_type text,
  p_shift jsonb
)
returns text
language plpgsql
security definer
set search_path = ''
as $$
declare
  c public.integration_connections;
  v_event uuid;
  v_status text;
begin
  select * into c from public.integration_connections where id = p_connection_id;
  if c.id is null or c.status = 'disconnected' then
    raise exception 'no such connection' using errcode = 'KO404';
  end if;

  insert into public.integration_webhook_events (org_id, connection_id, event_id, event_type, external_id)
  values (c.org_id, c.id, p_event_id, left(p_event_type, 100), left(p_shift ->> 'id', 100))
  on conflict (connection_id, event_id) do nothing
  returning id into v_event;

  if v_event is null then
    update public.integration_webhook_events
       set duplicates = duplicates + 1
     where connection_id = c.id and event_id = p_event_id;
    return 'duplicate';
  end if;

  if p_event_type in ('shift.created', 'shift.updated') then
    v_status := private.roster_upsert_shift(c.id, c.org_id, p_shift, null);
  elsif p_event_type = 'shift.deleted' then
    v_status := private.roster_upsert_shift(
      c.id, c.org_id, p_shift || jsonb_build_object('deleted', true), null);
  else
    v_status := 'ignored';
  end if;

  update public.integration_webhook_events set status = v_status where id = v_event;
  return v_status;
end;
$$;

-- Claims a sync run for one worker. Returns null when the connection is not active or
-- another worker holds a run (heartbeat in the last 2 minutes). A run that died or failed
-- within the last 6 hours is RESUMED from its saved cursor; an older one starts over,
-- because its first pages would be too old to trust.
create function public.roster_claim_run(p_connection_id uuid, p_kind text)
returns public.integration_sync_runs
language plpgsql
security definer
set search_path = ''
as $$
declare
  c public.integration_connections;
  r public.integration_sync_runs;
begin
  select * into c from public.integration_connections where id = p_connection_id for update;
  if c.id is null or c.status <> 'active' then
    return null;
  end if;

  select * into r
    from public.integration_sync_runs
   where connection_id = c.id
   order by started_at desc
   limit 1
   for update;

  if r.id is not null and r.status = 'running' and r.heartbeat_at > now() - interval '2 minutes' then
    return null;
  end if;

  if r.id is not null and r.status in ('running', 'failed')
     and r.started_at > now() - interval '6 hours' and r.attempts < 5 then
    update public.integration_sync_runs
       set status = 'running', heartbeat_at = now(), attempts = attempts + 1,
           finished_at = null, error = null
     where id = r.id
    returning * into r;
    return r;
  end if;

  if r.id is not null and r.status = 'running' then
    update public.integration_sync_runs
       set status = 'failed', finished_at = now(), error = coalesce(error, 'abandoned')
     where id = r.id;
  end if;

  insert into public.integration_sync_runs
    (org_id, connection_id, kind, window_from, window_to, heartbeat_at)
  values
    (c.org_id, c.id, p_kind, private.today() - 7, private.today() + 28, now())
  returning * into r;
  return r;
end;
$$;

create function private.roster_running_run(p_run_id uuid)
returns public.integration_sync_runs
language plpgsql
set search_path = ''
as $$
declare
  r public.integration_sync_runs;
begin
  select * into r from public.integration_sync_runs where id = p_run_id for update;
  if r.id is null or r.status <> 'running' then
    raise exception 'sync run % is not running', p_run_id using errcode = 'KO409';
  end if;
  return r;
end;
$$;

-- One page of provider employees, and the cursor of the next page, in one transaction.
create function public.roster_save_employees(
  p_run_id uuid,
  p_employees jsonb,
  p_next_cursor text
)
returns public.integration_sync_runs
language plpgsql
security definer
set search_path = ''
as $$
declare
  r public.integration_sync_runs := private.roster_running_run(p_run_id);
  item jsonb;
begin
  if jsonb_typeof(p_employees) is distinct from 'array' then
    raise exception 'employees must be an array' using errcode = 'KO422';
  end if;
  for item in select value from jsonb_array_elements(p_employees)
  loop
    if jsonb_typeof(item -> 'id') is distinct from 'string'
       or jsonb_typeof(item -> 'name') is distinct from 'string'
       or length(item ->> 'id') not between 1 and 100
       or length(btrim(item ->> 'name')) = 0 then
      r.skipped := r.skipped + 1;
      continue;
    end if;
    insert into public.external_employees as e
      (org_id, connection_id, external_id, display_name, is_active, last_seen_run_id)
    values
      (r.org_id, r.connection_id, item ->> 'id', left(btrim(item ->> 'name'), 200),
       coalesce((item ->> 'active')::boolean, true), r.id)
    on conflict (connection_id, external_id) do update
       set display_name = excluded.display_name,
           is_active = excluded.is_active,
           last_seen_run_id = excluded.last_seen_run_id,
           updated_at = now();
  end loop;

  if p_next_cursor is null then
    perform private.roster_auto_link(r.connection_id);
  end if;

  update public.integration_sync_runs
     set pages = pages + 1,
         skipped = r.skipped,
         cursor = p_next_cursor,
         phase = case when p_next_cursor is null then 'shifts' else 'employees' end,
         heartbeat_at = now()
   where id = r.id
  returning * into r;
  return r;
end;
$$;

-- One page of provider shifts, and the cursor of the next page, in one transaction.
-- An invalid record is skipped and counted; it does not stop the rest of the page.
create function public.roster_apply_page(p_run_id uuid, p_shifts jsonb, p_next_cursor text)
returns public.integration_sync_runs
language plpgsql
security definer
set search_path = ''
as $$
declare
  r public.integration_sync_runs := private.roster_running_run(p_run_id);
  item jsonb;
  v_action text;
begin
  if jsonb_typeof(p_shifts) is distinct from 'array' then
    raise exception 'shifts must be an array' using errcode = 'KO422';
  end if;
  for item in select value from jsonb_array_elements(p_shifts)
  loop
    begin
      v_action := private.roster_upsert_shift(r.connection_id, r.org_id, item, r.id);
    exception
      when sqlstate 'KO422' or invalid_text_representation or invalid_datetime_format
        or datetime_field_overflow or numeric_value_out_of_range then
        v_action := 'invalid';
    end;
    r.received := r.received + 1;
    case v_action
      when 'created' then r.created := r.created + 1;
      when 'updated' then r.updated := r.updated + 1;
      when 'removed' then r.removed := r.removed + 1;
      when 'unchanged', 'stale' then r.unchanged := r.unchanged + 1;
      else r.skipped := r.skipped + 1;  -- unmatched, conflict, invalid
    end case;
  end loop;

  update public.integration_sync_runs
     set pages = pages + 1,
         received = r.received,
         created = r.created,
         updated = r.updated,
         removed = r.removed,
         unchanged = r.unchanged,
         skipped = r.skipped,
         cursor = p_next_cursor,
         phase = case when p_next_cursor is null then 'done' else 'shifts' end,
         heartbeat_at = now()
   where id = r.id
  returning * into r;
  return r;
end;
$$;

-- The run has read every page: only now may shifts that the provider no longer lists (in
-- the run's window) be taken as deleted.
create function public.roster_finish_run(p_run_id uuid, p_retries integer, p_rate_limited integer)
returns public.integration_sync_runs
language plpgsql
security definer
set search_path = ''
as $$
declare
  r public.integration_sync_runs := private.roster_running_run(p_run_id);
  v_id uuid;
  v_removed integer := 0;
begin
  if r.phase <> 'done' then
    raise exception 'sync run % has pages left', r.id using errcode = 'KO409';
  end if;

  for v_id in
    select id from public.external_shifts
     where connection_id = r.connection_id
       and not deleted
       and (starts_at at time zone 'Europe/Helsinki')::date between r.window_from and r.window_to
       and last_seen_run_id is distinct from r.id
  loop
    update public.external_shifts
       set deleted = true, deleted_reason = 'missing', updated_at = now()
     where id = v_id;
    if private.roster_apply_external_shift(v_id) = 'removed' then
      v_removed := v_removed + 1;
    end if;
  end loop;

  update public.integration_sync_runs
     set status = 'succeeded',
         removed = removed + v_removed,
         retries = retries + greatest(coalesce(p_retries, 0), 0),
         rate_limited = rate_limited + greatest(coalesce(p_rate_limited, 0), 0),
         finished_at = now(),
         heartbeat_at = null
   where id = r.id
  returning * into r;

  update public.integration_connections
     set last_success_at = now(), last_error = null, consecutive_failures = 0
   where id = r.connection_id;
  return r;
end;
$$;

-- The run stopped on an error. The cursor stays, so the retry resumes from there.
-- `alert` is true on the first failure in a row: supervisors get one push, not one per retry.
create function public.roster_fail_run(
  p_run_id uuid,
  p_error text,
  p_retries integer,
  p_rate_limited integer
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  r public.integration_sync_runs;
  v_failures integer;
begin
  select * into r from public.integration_sync_runs where id = p_run_id for update;
  if r.id is null then
    raise exception 'no such sync run' using errcode = 'KO404';
  end if;
  update public.integration_sync_runs
     set status = 'failed',
         error = left(coalesce(p_error, 'unknown error'), 500),
         retries = retries + greatest(coalesce(p_retries, 0), 0),
         rate_limited = rate_limited + greatest(coalesce(p_rate_limited, 0), 0),
         finished_at = now(),
         heartbeat_at = null
   where id = r.id;

  update public.integration_connections
     set consecutive_failures = consecutive_failures + 1,
         last_error = left(coalesce(p_error, 'unknown error'), 500)
   where id = r.connection_id
  returning consecutive_failures into v_failures;

  return jsonb_build_object('org_id', r.org_id, 'alert', v_failures = 1);
end;
$$;

-- The worker ran out of time: leave the run for the next worker, which resumes it at once.
create function public.roster_pause_run(p_run_id uuid, p_retries integer, p_rate_limited integer)
returns void
language sql
security definer
set search_path = ''
as $$
  update public.integration_sync_runs
     set heartbeat_at = null,
         retries = retries + greatest(coalesce(p_retries, 0), 0),
         rate_limited = rate_limited + greatest(coalesce(p_rate_limited, 0), 0)
   where id = p_run_id and status = 'running';
$$;

-- Which connections need a worker now (the 15-minute cron job asks this):
--   resume   a running run that lost its worker (no heartbeat for 2 minutes)
--   retry    the last run failed: try again after 5, 15 and 45 minutes, then wait for the night
--   nightly  the full sync of tonight (02:00 Helsinki) has not started yet
create function public.roster_due_connections(p_now timestamptz default now())
returns table (connection_id uuid, reason text)
language sql
stable
security definer
set search_path = ''
as $$
  with latest as (
    select distinct on (r.connection_id) r.*
      from public.integration_sync_runs r
     order by r.connection_id, r.started_at desc
  ), tonight as (
    select (((p_now at time zone 'Europe/Helsinki')::date + time '02:00')
            at time zone 'Europe/Helsinki') as at
  )
  select d.id, d.reason
    from (
      select c.id,
             case
               when l.status = 'running'
                    and coalesce(l.heartbeat_at, '-infinity'::timestamptz)
                        < p_now - interval '2 minutes' then 'resume'
               when l.status = 'failed'
                    and c.consecutive_failures between 1 and 3
                    and l.finished_at
                        < p_now - interval '5 minutes' * power(3, c.consecutive_failures - 1)
                 then 'retry'
               when p_now >= t.at
                    and (l.id is null or (l.started_at < t.at and l.status <> 'running'))
                 then 'nightly'
             end as reason
        from public.integration_connections c
        left join latest l on l.connection_id = c.id
        cross join tonight t
       where c.status = 'active'
    ) d
   where d.reason is not null;
$$;

-- Disconnects: secrets deleted from Vault, imported shifts become manual ones, the mirror
-- is dropped. Sync runs and webhook events stay as history.
create function public.roster_disconnect(p_connection_id uuid, p_user_id uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  c public.integration_connections;
begin
  select * into c from public.integration_connections where id = p_connection_id for update;
  if c.id is null or c.status = 'disconnected' then
    raise exception 'no such connection' using errcode = 'KO404';
  end if;
  if not exists (select 1 from public.staff
                  where user_id = p_user_id and org_id = c.org_id
                    and role = 'supervisor' and is_active) then
    raise exception 'only supervisors manage integrations' using errcode = 'KO403';
  end if;

  update public.shifts s
     set source = 'manual'
    from public.external_shifts x
   where x.connection_id = c.id and x.applied_shift_id = s.id;
  delete from public.external_shifts where connection_id = c.id;
  delete from public.external_employees where connection_id = c.id;

  update public.integration_sync_runs
     set status = 'failed', error = 'disconnected', finished_at = now(), heartbeat_at = null
   where connection_id = c.id and status = 'running';

  delete from vault.secrets where id in (c.token_secret_id, c.webhook_secret_id);
  update public.integration_connections
     set status = 'disconnected',
         disconnected_by = p_user_id,
         disconnected_at = now(),
         token_secret_id = null,
         webhook_secret_id = null,
         webhook_subscription_id = null
   where id = c.id;
end;
$$;

-- Old webhook events, sync runs and OAuth states are not kept forever.
create function private.cleanup_integration_logs()
returns void
language sql
set search_path = ''
as $$
  delete from public.integration_webhook_events where received_at < now() - interval '30 days';
  delete from public.integration_sync_runs
   where status <> 'running' and started_at < now() - interval '90 days';
  delete from public.integration_oauth_states where created_at < now() - interval '1 day';
$$;

-- ---------------------------------------------------------------------------
-- Privileges
-- ---------------------------------------------------------------------------
revoke all on function public.begin_roster_oauth(text, text, text) from public, anon;
revoke all on function public.claim_roster_oauth_state(text) from public, anon;
revoke all on function public.request_roster_sync() from public, anon;
revoke all on function public.link_roster_employee(uuid, uuid) from public, anon;
grant execute on function public.begin_roster_oauth(text, text, text) to authenticated, service_role;
grant execute on function public.claim_roster_oauth_state(text) to authenticated, service_role;
grant execute on function public.request_roster_sync() to authenticated, service_role;
grant execute on function public.link_roster_employee(uuid, uuid) to authenticated, service_role;

revoke all on function public.roster_save_connection(uuid, uuid, text, text, text[], jsonb, text, text)
  from public, anon, authenticated;
revoke all on function public.roster_get_credentials(uuid) from public, anon, authenticated;
revoke all on function public.roster_store_tokens(uuid, jsonb) from public, anon, authenticated;
revoke all on function public.roster_mark_reauth_required(uuid, text) from public, anon, authenticated;
revoke all on function public.roster_webhook_secret(text) from public, anon, authenticated;
revoke all on function public.roster_apply_webhook_event(uuid, text, text, jsonb)
  from public, anon, authenticated;
revoke all on function public.roster_claim_run(uuid, text) from public, anon, authenticated;
revoke all on function public.roster_save_employees(uuid, jsonb, text) from public, anon, authenticated;
revoke all on function public.roster_apply_page(uuid, jsonb, text) from public, anon, authenticated;
revoke all on function public.roster_finish_run(uuid, integer, integer) from public, anon, authenticated;
revoke all on function public.roster_fail_run(uuid, text, integer, integer) from public, anon, authenticated;
revoke all on function public.roster_pause_run(uuid, integer, integer) from public, anon, authenticated;
revoke all on function public.roster_due_connections(timestamptz) from public, anon, authenticated;
revoke all on function public.roster_disconnect(uuid, uuid) from public, anon, authenticated;
grant execute on function public.roster_save_connection(uuid, uuid, text, text, text[], jsonb, text, text)
  to service_role;
grant execute on function public.roster_get_credentials(uuid) to service_role;
grant execute on function public.roster_store_tokens(uuid, jsonb) to service_role;
grant execute on function public.roster_mark_reauth_required(uuid, text) to service_role;
grant execute on function public.roster_webhook_secret(text) to service_role;
grant execute on function public.roster_apply_webhook_event(uuid, text, text, jsonb) to service_role;
grant execute on function public.roster_claim_run(uuid, text) to service_role;
grant execute on function public.roster_save_employees(uuid, jsonb, text) to service_role;
grant execute on function public.roster_apply_page(uuid, jsonb, text) to service_role;
grant execute on function public.roster_finish_run(uuid, integer, integer) to service_role;
grant execute on function public.roster_fail_run(uuid, text, integer, integer) to service_role;
grant execute on function public.roster_pause_run(uuid, integer, integer) to service_role;
grant execute on function public.roster_due_connections(timestamptz) to service_role;
grant execute on function public.roster_disconnect(uuid, uuid) to service_role;

-- ---------------------------------------------------------------------------
-- Schedules
-- ---------------------------------------------------------------------------
-- Every 15 minutes: call roster-sync only when some connection is due (see above).
select cron.schedule(
  'kotiohjaus-roster-sync', '*/15 * * * *',
  $job$select private.call_edge_function('roster-sync', '{}'::jsonb)
        where exists (select 1 from public.roster_due_connections())$job$);

select cron.schedule(
  'kotiohjaus-integration-cleanup', '40 1 * * *',
  $job$select private.cleanup_integration_logs()$job$);
