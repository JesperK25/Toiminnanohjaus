-- Kotiohjaus · 06 Realtime broadcasts, webhook triggers and scheduled jobs

-- ---------------------------------------------------------------------------
-- Realtime: private Broadcast channels, authorised by RLS on realtime.messages.
--   board:{org}:{team}:{date}   supervisors of that organisation (the schedule board)
--   org:{org}:incidents         supervisors of that organisation
--   user:{uid}                  that user only (the employee app)
-- ---------------------------------------------------------------------------
create policy kotiohjaus_realtime_read on realtime.messages
  for select to authenticated
  using (
    realtime.messages.extension = 'broadcast'
    and (select private.current_org_id()) is not null
    and (
      (select realtime.topic()) = 'user:' || (select auth.uid())::text
      or (
        (select private.is_supervisor())
        and (
          (select realtime.topic()) like 'board:' || (select private.current_org_id())::text || ':%'
          or (select realtime.topic()) = 'org:' || (select private.current_org_id())::text || ':incidents'
        )
      )
    )
  );

-- Broadcasts must never break the write that caused them.
create function private.visits_broadcast()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  r public.visits;
begin
  if tg_op = 'DELETE' then
    r := old;
  else
    r := new;
  end if;

  begin
    perform realtime.broadcast_changes(
      'board:' || r.org_id::text || ':' || r.team_id::text || ':' || r.visit_date::text,
      tg_op, tg_op, tg_table_name, tg_table_schema, new, old);

    -- The employee app only needs a nudge; it then refetches through RLS.
    if private.is_published(r.team_id, r.visit_date) then
      if r.assigned_to is not null then
        perform realtime.send(
          jsonb_build_object('visit_id', r.id, 'visit_date', r.visit_date),
          'visit_changed', 'user:' || r.assigned_to::text, true);
      end if;
      if tg_op = 'UPDATE' and old.assigned_to is not null
         and old.assigned_to is distinct from new.assigned_to then
        perform realtime.send(
          jsonb_build_object('visit_id', r.id, 'visit_date', r.visit_date),
          'visit_changed', 'user:' || old.assigned_to::text, true);
      end if;
    end if;
  exception when others then
    raise warning 'visits_broadcast failed: %', sqlerrm;
  end;

  return null;
end;
$$;

create trigger visits_broadcast
  after insert or update or delete on public.visits
  for each row execute function private.visits_broadcast();

create function private.list_publications_broadcast()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  e record;
  v_payload jsonb := jsonb_build_object(
    'team_id', new.team_id, 'visit_date', new.visit_date, 'published_at', new.published_at);
begin
  begin
    perform realtime.send(
      v_payload, 'list_published',
      'board:' || new.org_id::text || ':' || new.team_id::text || ':' || new.visit_date::text, true);

    for e in
      select distinct assigned_to from public.visits
       where team_id = new.team_id and visit_date = new.visit_date and assigned_to is not null
    loop
      perform realtime.send(v_payload, 'list_published', 'user:' || e.assigned_to::text, true);
    end loop;
  exception when others then
    raise warning 'list_publications_broadcast failed: %', sqlerrm;
  end;
  return null;
end;
$$;

create trigger list_publications_broadcast
  after insert or update on public.list_publications
  for each row execute function private.list_publications_broadcast();

create function private.incidents_broadcast()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  begin
    perform realtime.send(
      jsonb_build_object('incident_id', new.id, 'visit_id', new.visit_id, 'op', tg_op),
      'incident_changed', 'org:' || new.org_id::text || ':incidents', true);
  exception when others then
    raise warning 'incidents_broadcast failed: %', sqlerrm;
  end;
  return null;
end;
$$;

create trigger incidents_broadcast
  after insert or update on public.incidents
  for each row execute function private.incidents_broadcast();

-- ---------------------------------------------------------------------------
-- Webhooks to Edge Functions: pg_net + the project URL and secret key from Vault.
-- The key is never written into a migration. Locally, `npm run db:secrets` stores it.
-- When the secrets are missing (for example while seeding) the call is skipped.
-- ---------------------------------------------------------------------------
create function private.call_edge_function(p_name text, p_body jsonb)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_url text;
  v_key text;
begin
  select decrypted_secret into v_url from vault.decrypted_secrets where name = 'project_url';
  select decrypted_secret into v_key from vault.decrypted_secrets where name = 'secret_key';
  if v_url is null or v_key is null then
    return;
  end if;

  perform net.http_post(
    url := v_url || '/functions/v1/' || p_name,
    headers := jsonb_build_object('Content-Type', 'application/json', 'apikey', v_key),
    body := coalesce(p_body, '{}'::jsonb),
    timeout_milliseconds := 10000);
exception when others then
  raise warning 'call_edge_function(%) failed: %', p_name, sqlerrm;
end;
$$;

-- Fires only when the list is published and a meaningful column changed.
-- Plain sort_order changes never push.
create function private.visits_notify_changed()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_changes text[] := '{}';
begin
  if new.visit_date < private.today() or not private.is_published(new.team_id, new.visit_date) then
    return null;
  end if;

  if new.assigned_to is distinct from old.assigned_to then
    v_changes := v_changes || 'assignee'::text;
  end if;
  if new.window_start is distinct from old.window_start
     or new.window_end is distinct from old.window_end then
    v_changes := v_changes || 'time'::text;
  end if;
  if new.instructions is distinct from old.instructions or new.tasks is distinct from old.tasks then
    v_changes := v_changes || 'instructions'::text;
  end if;
  if new.status = 'cancelled' and old.status <> 'cancelled' then
    v_changes := v_changes || 'cancelled'::text;
  end if;

  if cardinality(v_changes) = 0 then
    return null;
  end if;

  perform private.call_edge_function(
    'notify-visit-changed',
    jsonb_build_object(
      'visit_id', new.id,
      'org_id', new.org_id,
      'team_id', new.team_id,
      'visit_date', new.visit_date,
      'window_start', new.window_start,
      'assigned_to', new.assigned_to,
      'old_assigned_to', old.assigned_to,
      'changes', to_jsonb(v_changes)));
  return null;
end;
$$;

create trigger visits_notify_changed
  after update on public.visits
  for each row execute function private.visits_notify_changed();

create function private.incidents_notify()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_team uuid;
begin
  select team_id into v_team from public.visits where id = new.visit_id;
  perform private.call_edge_function(
    'notify-incident',
    jsonb_build_object(
      'incident_id', new.id,
      'org_id', new.org_id,
      'team_id', v_team,
      'visit_id', new.visit_id,
      'type', new.type,
      'created_at', new.created_at));
  return null;
end;
$$;

create trigger incidents_notify
  after insert on public.incidents
  for each row execute function private.incidents_notify();

-- ---------------------------------------------------------------------------
-- Scheduled jobs (pg_cron).
-- ---------------------------------------------------------------------------
select cron.schedule(
  'kotiohjaus-check-late-visits', '*/10 * * * *',
  $job$select private.call_edge_function('check-late-visits', '{}'::jsonb)$job$);

select cron.schedule(
  'kotiohjaus-check-push-receipts', '*/15 * * * *',
  $job$select private.call_edge_function('check-push-receipts', '{}'::jsonb)$job$);

-- Keep the next two weeks of visits generated (01:15 UTC, night in Helsinki).
select cron.schedule(
  'kotiohjaus-generate-visits', '15 1 * * *',
  $job$select private.generate_visits_all_orgs(14)$job$);
