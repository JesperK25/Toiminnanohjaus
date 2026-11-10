-- Kotiohjaus · 01 foundation
-- Extensions, the non-exposed `private` schema, default privileges and enums.

create extension if not exists pg_net with schema extensions;
create extension if not exists pg_cron with schema pg_catalog;

-- Helper functions live here. The schema is NOT one of the Data API's exposed schemas,
-- so nothing in it can be called over HTTP even when EXECUTE is granted.
create schema if not exists private;
revoke all on schema private from public;
grant usage on schema private to authenticated, service_role;

-- Nothing is reachable through the Data API unless a migration grants it explicitly.
alter default privileges for role postgres revoke execute on functions from public;
alter default privileges for role postgres in schema public revoke all on tables from anon, authenticated;
alter default privileges for role postgres in schema public revoke all on sequences from anon, authenticated;
alter default privileges for role postgres in schema public revoke all on functions from anon, authenticated;

create type public.staff_role as enum ('supervisor', 'employee');
create type public.visit_status as enum ('planned', 'in_progress', 'done', 'cancelled', 'missed');
create type public.incident_type as enum ('no_answer', 'need_help', 'other');
create type public.notification_channel as enum ('expo', 'onesignal');
create type public.notification_status as enum ('sent', 'delivered', 'error', 'skipped');

-- tasks = [{ "id": "...", "label": "..." }]
create function private.valid_tasks(p jsonb)
returns boolean
language sql
immutable
set search_path = ''
as $$
  select case
    when p is null or jsonb_typeof(p) <> 'array' then false
    else not exists (
      select 1
        from jsonb_array_elements(p) e
       where jsonb_typeof(e) <> 'object'
          or coalesce(e ->> 'id', '') = ''
          or coalesce(btrim(e ->> 'label'), '') = ''
    )
  end;
$$;
