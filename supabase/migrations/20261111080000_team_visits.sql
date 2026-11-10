-- Kotiohjaus · 07 team list for employees ("Toisten hoitajien käynnit")
--
-- An employee can see WHEN their colleagues visit WHOM today, so the team can
-- coordinate and cover for each other. This widens need-to-know on purpose, and
-- only this far:
--
--   shown      time window, duration, status, the colleague's name, the CLIENT'S NAME
--   not shown  address, phone, access instructions, important notes, visit instructions,
--              tasks and documentation. Those stay with the visit's own assignee and
--              still go through get_client_for_visit(), which writes the access log.
--
-- Scope: the caller's own team, today (Helsinki), published list only, visits assigned
-- to someone else, cancelled visits left out.
--
-- The RLS policies do not change. An employee still cannot read another employee's
-- `visits` row or the `clients` row behind it; this function is the only path, and it
-- returns a fixed, narrow set of columns.

create function public.get_team_visits()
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
stable
security definer
set search_path = ''
as $$
declare
  me public.staff := private.caller();
begin
  if me.role <> 'employee' then
    raise exception 'the team list is for employees' using errcode = 'KO403';
  end if;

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

revoke all on function public.get_team_visits() from public, anon;
grant execute on function public.get_team_visits() to authenticated, service_role;
