// Board data: types, the row -> BoardVisit mapper and the loader.
// The loader works with both the server client (initial render) and the browser client
// (refetch after a conflict), because both speak the same typed Supabase API under RLS.
import { parseTasks } from '@kotiohjaus/shared';
import type { BoardVisit, Database, ShiftInfo } from '@kotiohjaus/shared';
import type { SupabaseClient } from '@supabase/supabase-js';

export type VisitRow = Database['public']['Tables']['visits']['Row'];

export interface BoardEmployee {
  id: string;
  name: string;
  title: string | null;
  /** null = no shift on this day. */
  shift: ShiftInfo | null;
  qualificationIds: string[];
}

export interface BoardTeam {
  id: string;
  name: string;
}

export interface BoardData {
  date: string;
  orgId: string;
  team: BoardTeam;
  teams: BoardTeam[];
  /** Employees of the team who are on shift, then anyone else who has a visit this day. */
  employees: BoardEmployee[];
  qualifications: Record<string, string>;
  /** Client names by id. Supervisors may read every client of their organisation. */
  clientNames: Record<string, string>;
  visits: BoardVisit[];
  publishedAt: string | null;
}

export function toBoardVisit(row: VisitRow, clientName: string): BoardVisit {
  return {
    id: row.id,
    clientId: row.client_id,
    clientName,
    planId: row.plan_id,
    windowStart: row.window_start,
    windowEnd: row.window_end,
    durationMin: row.duration_min,
    requiredQualificationId: row.required_qualification_id,
    instructions: row.instructions,
    tasks: parseTasks(row.tasks),
    assignedTo: row.assigned_to,
    sortOrder: row.sort_order,
    status: row.status,
    version: row.version,
  };
}

function fail(what: string, message: string): never {
  throw new Error(`${what}: ${message}`);
}

/**
 * Loads everything the schedule board needs for one team and day.
 * Returns null when the organisation has no team yet.
 */
export async function loadBoard(
  supabase: SupabaseClient<Database>,
  args: { orgId: string; date: string; teamId: string | null },
): Promise<BoardData | null> {
  const { data: teamRows, error: teamError } = await supabase
    .from('teams')
    .select('id, name')
    .order('name');
  if (teamError) fail('teams', teamError.message);
  const teams = teamRows ?? [];
  const team = teams.find((t) => t.id === args.teamId) ?? teams[0];
  if (!team) return null;

  const [visitsRes, staffRes, shiftsRes, qualsRes, staffQualsRes, publicationRes] =
    await Promise.all([
      supabase.from('visits').select('*').eq('team_id', team.id).eq('visit_date', args.date),
      supabase
        .from('staff')
        .select('user_id, full_name, title, team_id, role, is_active')
        .eq('role', 'employee')
        .order('full_name'),
      supabase.from('shifts').select('user_id, starts_at, ends_at').eq('shift_date', args.date),
      supabase.from('qualifications').select('id, name'),
      supabase.from('staff_qualifications').select('user_id, qualification_id'),
      supabase
        .from('list_publications')
        .select('published_at')
        .eq('team_id', team.id)
        .eq('visit_date', args.date)
        .maybeSingle(),
    ]);
  if (visitsRes.error) fail('visits', visitsRes.error.message);
  if (staffRes.error) fail('staff', staffRes.error.message);
  if (shiftsRes.error) fail('shifts', shiftsRes.error.message);
  if (qualsRes.error) fail('qualifications', qualsRes.error.message);
  if (staffQualsRes.error) fail('staff_qualifications', staffQualsRes.error.message);

  const visitRows = visitsRes.data ?? [];
  const clientIds = [...new Set(visitRows.map((v) => v.client_id))];
  const clientNames: Record<string, string> = {};
  if (clientIds.length > 0) {
    const { data: clients, error } = await supabase
      .from('clients')
      .select('id, full_name')
      .in('id', clientIds);
    if (error) fail('clients', error.message);
    for (const c of clients ?? []) clientNames[c.id] = c.full_name;
  }

  const shiftByUser = new Map<string, ShiftInfo>();
  for (const s of shiftsRes.data ?? []) {
    shiftByUser.set(s.user_id, { userId: s.user_id, startsAt: s.starts_at, endsAt: s.ends_at });
  }
  const qualsByUser = new Map<string, string[]>();
  for (const q of staffQualsRes.data ?? []) {
    const list = qualsByUser.get(q.user_id);
    if (list) list.push(q.qualification_id);
    else qualsByUser.set(q.user_id, [q.qualification_id]);
  }

  const assignees = new Set(visitRows.map((v) => v.assigned_to).filter((id) => id !== null));
  const employees: BoardEmployee[] = (staffRes.data ?? [])
    .filter((s) => {
      const onShiftInTeam = s.is_active && s.team_id === team.id && shiftByUser.has(s.user_id);
      return onShiftInTeam || assignees.has(s.user_id);
    })
    .map((s) => ({
      id: s.user_id,
      name: s.full_name,
      title: s.title,
      shift: shiftByUser.get(s.user_id) ?? null,
      qualificationIds: qualsByUser.get(s.user_id) ?? [],
    }));

  return {
    date: args.date,
    orgId: args.orgId,
    team,
    teams,
    employees,
    qualifications: Object.fromEntries((qualsRes.data ?? []).map((q) => [q.id, q.name])),
    clientNames,
    visits: visitRows.map((v) => toBoardVisit(v, clientNames[v.client_id] ?? '—')),
    publishedAt: publicationRes.data?.published_at ?? null,
  };
}
