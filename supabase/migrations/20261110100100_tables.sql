-- Kotiohjaus · 02 tables
-- Every tenant table carries org_id. Composite foreign keys (org_id, x_id) -> parent (org_id, id)
-- make cross-tenant references impossible at the schema level, not only through RLS.
-- There is deliberately no column for a Finnish personal identity code (henkilötunnus).

create table public.organizations (
  id uuid primary key default gen_random_uuid(),
  name text not null check (length(btrim(name)) > 0),
  time_zone text not null default 'Europe/Helsinki',
  created_at timestamptz not null default now()
);

create table public.teams (
  id uuid primary key default gen_random_uuid(),
  org_id uuid not null references public.organizations (id),
  name text not null check (length(btrim(name)) > 0),
  created_at timestamptz not null default now(),
  unique (org_id, name),
  unique (org_id, id)
);

-- For supervisors, team_id means "alerts for this team"; null means alerts for every team.
-- The phone number lives in auth.users.
create table public.staff (
  user_id uuid primary key references auth.users (id) on delete cascade,
  org_id uuid not null references public.organizations (id),
  team_id uuid,
  role public.staff_role not null,
  full_name text not null check (length(btrim(full_name)) > 0),
  title text,
  is_active boolean not null default true,
  created_at timestamptz not null default now(),
  unique (org_id, user_id),
  foreign key (org_id, team_id) references public.teams (org_id, id)
);
create index staff_org_idx on public.staff (org_id);

create table public.qualifications (
  id uuid primary key default gen_random_uuid(),
  org_id uuid not null references public.organizations (id),
  name text not null check (length(btrim(name)) > 0),
  created_at timestamptz not null default now(),
  unique (org_id, name),
  unique (org_id, id)
);

create table public.staff_qualifications (
  org_id uuid not null,
  user_id uuid not null,
  qualification_id uuid not null,
  created_at timestamptz not null default now(),
  primary key (user_id, qualification_id),
  foreign key (org_id, user_id) references public.staff (org_id, user_id) on delete cascade,
  foreign key (org_id, qualification_id) references public.qualifications (org_id, id) on delete cascade
);

-- One shift per employee per local day in the MVP. shift_date is derived, never written.
create table public.shifts (
  id uuid primary key default gen_random_uuid(),
  org_id uuid not null,
  user_id uuid not null,
  starts_at timestamptz not null,
  ends_at timestamptz not null,
  shift_date date generated always as ((starts_at at time zone 'Europe/Helsinki')::date) stored,
  created_at timestamptz not null default now(),
  check (ends_at > starts_at),
  unique (user_id, shift_date),
  foreign key (org_id, user_id) references public.staff (org_id, user_id) on delete cascade
);
create index shifts_org_date_idx on public.shifts (org_id, shift_date);

-- Non-sensitive basics that the list view needs.
create table public.clients (
  id uuid primary key default gen_random_uuid(),
  org_id uuid not null references public.organizations (id),
  team_id uuid not null,
  full_name text not null check (length(btrim(full_name)) > 0),
  street_address text not null,
  postal_code text not null,
  city text not null,
  is_active boolean not null default true,
  created_at timestamptz not null default now(),
  unique (org_id, id),
  foreign key (org_id, team_id) references public.teams (org_id, id)
);
create index clients_org_team_idx on public.clients (org_id, team_id);

-- Sensitive fields. There is no direct SELECT path: they are read only through RPCs
-- that write the access log.
create table public.client_details (
  client_id uuid primary key,
  org_id uuid not null,
  phone text,
  access_instructions text,
  important_notes text,
  updated_at timestamptz not null default now(),
  updated_by uuid references auth.users (id) on delete set null,
  foreign key (org_id, client_id) references public.clients (org_id, id) on delete cascade
);

create table public.client_visit_plans (
  id uuid primary key default gen_random_uuid(),
  org_id uuid not null,
  client_id uuid not null,
  weekdays smallint[] not null
    check (cardinality(weekdays) > 0 and weekdays <@ array[1, 2, 3, 4, 5, 6, 7]::smallint[]),
  window_start time not null,
  window_end time not null,
  duration_min integer not null check (duration_min between 5 and 480),
  required_qualification_id uuid,
  default_instructions text,
  tasks jsonb not null default '[]'::jsonb check (private.valid_tasks(tasks)),
  valid_from date not null default current_date,
  valid_to date,
  is_active boolean not null default true,
  created_at timestamptz not null default now(),
  check (window_end > window_start),
  check (valid_to is null or valid_to >= valid_from),
  unique (org_id, id),
  foreign key (org_id, client_id) references public.clients (org_id, id),
  foreign key (org_id, required_qualification_id) references public.qualifications (org_id, id)
);
create index client_visit_plans_client_idx on public.client_visit_plans (client_id);

-- Windows are absolute instants computed from the plan's local times, so DST is handled.
-- The qualification is copied onto the visit so extra visits can require one too.
create table public.visits (
  id uuid primary key default gen_random_uuid(),
  org_id uuid not null,
  team_id uuid not null,
  client_id uuid not null,
  plan_id uuid,
  visit_date date not null,
  window_start timestamptz not null,
  window_end timestamptz not null,
  duration_min integer not null check (duration_min between 5 and 480),
  required_qualification_id uuid,
  instructions text,
  tasks jsonb not null default '[]'::jsonb check (private.valid_tasks(tasks)),
  assigned_to uuid,
  sort_order integer not null default 0,
  status public.visit_status not null default 'planned',
  started_at timestamptz,
  ended_at timestamptz,
  late_alerted_at timestamptz,
  cancel_reason text,
  version integer not null default 1,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  check (window_end > window_start),
  check (visit_date = (window_start at time zone 'Europe/Helsinki')::date),
  unique (plan_id, visit_date),
  unique (org_id, id),
  foreign key (org_id, team_id) references public.teams (org_id, id),
  foreign key (org_id, client_id) references public.clients (org_id, id),
  foreign key (org_id, plan_id) references public.client_visit_plans (org_id, id),
  foreign key (org_id, required_qualification_id) references public.qualifications (org_id, id),
  foreign key (org_id, assigned_to) references public.staff (org_id, user_id)
);
create index visits_team_date_idx on public.visits (team_id, visit_date);
create index visits_assignee_date_idx on public.visits (assigned_to, visit_date);
create index visits_client_date_idx on public.visits (client_id, visit_date);

create table public.list_publications (
  org_id uuid not null,
  team_id uuid not null,
  visit_date date not null,
  published_at timestamptz not null default now(),
  published_by uuid not null,
  primary key (team_id, visit_date),
  foreign key (org_id, team_id) references public.teams (org_id, id),
  foreign key (org_id, published_by) references public.staff (org_id, user_id)
);

-- Append-only. The id may be generated on the client so offline retries are idempotent.
-- Corrections are new rows that point at the corrected row.
create table public.documentation (
  id uuid primary key default gen_random_uuid(),
  org_id uuid not null,
  client_id uuid not null,
  visit_id uuid,
  author_id uuid not null,
  body text not null check (length(btrim(body)) > 0),
  completed_tasks jsonb not null default '[]'::jsonb check (jsonb_typeof(completed_tasks) = 'array'),
  corrects_id uuid references public.documentation (id),
  client_created_at timestamptz,
  created_at timestamptz not null default now(),
  foreign key (org_id, client_id) references public.clients (org_id, id),
  foreign key (org_id, visit_id) references public.visits (org_id, id),
  foreign key (org_id, author_id) references public.staff (org_id, user_id)
);
create index documentation_client_created_idx on public.documentation (client_id, created_at desc);
create index documentation_visit_idx on public.documentation (visit_id);

create table public.incidents (
  id uuid primary key default gen_random_uuid(),
  org_id uuid not null,
  visit_id uuid not null,
  reported_by uuid not null,
  type public.incident_type not null,
  message text,
  created_at timestamptz not null default now(),
  resolved_at timestamptz,
  resolved_by uuid,
  foreign key (org_id, visit_id) references public.visits (org_id, id),
  foreign key (org_id, reported_by) references public.staff (org_id, user_id),
  foreign key (org_id, resolved_by) references public.staff (org_id, user_id)
);
create index incidents_org_created_idx on public.incidents (org_id, created_at desc);

-- team_id null = the whole organisation.
create table public.announcements (
  id uuid primary key default gen_random_uuid(),
  org_id uuid not null references public.organizations (id),
  team_id uuid,
  created_by uuid not null,
  body text not null check (length(btrim(body)) > 0),
  created_at timestamptz not null default now(),
  foreign key (org_id, team_id) references public.teams (org_id, id),
  foreign key (org_id, created_by) references public.staff (org_id, user_id)
);
create index announcements_org_created_idx on public.announcements (org_id, created_at desc);

-- Append-only. Written only by the logging RPCs.
create table public.access_log (
  id bigint generated always as identity primary key,
  org_id uuid not null,
  user_id uuid not null,
  client_id uuid not null,
  visit_id uuid,
  action text not null check (action in ('view_client', 'view_documentation')),
  created_at timestamptz not null default now(),
  foreign key (org_id, client_id) references public.clients (org_id, id)
);
create index access_log_org_created_idx on public.access_log (org_id, created_at desc);
create index access_log_client_idx on public.access_log (client_id, created_at desc);

create table public.push_tokens (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users (id) on delete cascade,
  expo_push_token text not null unique,
  platform text not null check (platform in ('android', 'ios')),
  created_at timestamptz not null default now(),
  last_seen_at timestamptz not null default now()
);
create index push_tokens_user_idx on public.push_tokens (user_id);

-- ticket_id + expo_push_token are used by the Expo receipt check.
create table public.notification_log (
  id uuid primary key default gen_random_uuid(),
  user_id uuid references auth.users (id) on delete set null,
  channel public.notification_channel not null,
  kind text not null,
  status public.notification_status not null,
  ticket_id text,
  expo_push_token text,
  error text,
  ref_id uuid,
  created_at timestamptz not null default now(),
  receipt_checked_at timestamptz
);
create index notification_log_user_idx on public.notification_log (user_id, created_at desc);
create index notification_log_pending_receipts_idx on public.notification_log (created_at)
  where channel = 'expo' and status = 'sent' and ticket_id is not null and receipt_checked_at is null;
