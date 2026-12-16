// Data access for the employee app. The `visits` and `clients` tables are closed to
// employees: every read goes through a database function that writes the access log.
//  - get_my_day: own visits on a PUBLISHED list, today or tomorrow, with the client's
//    name and address,
//  - get_my_visit: one own visit with its instructions,
//  - get_client_for_visit: sensitive details and documentation, on the day only.
import { parseCompletedTasks, parseTasks } from '@kotiohjaus/shared';
import type { Database, VisitStatus, VisitTask } from '@kotiohjaus/shared';
import { supabase } from './supabase';
import type { TeamVisit } from './teamVisits';

type VisitRow = Database['public']['Tables']['visits']['Row'];

export interface Visit {
  id: string;
  clientId: string;
  teamId: string;
  visitDate: string;
  windowStart: string;
  windowEnd: string;
  durationMin: number;
  instructions: string | null;
  tasks: VisitTask[];
  sortOrder: number;
  status: VisitStatus;
  startedAt: string | null;
  endedAt: string | null;
  version: number;
}

export interface ClientSummary {
  id: string;
  fullName: string;
  streetAddress: string;
  postalCode: string;
  city: string;
}

export interface DocumentationEntry {
  id: string;
  body: string;
  completedTasks: string[];
  correctsId: string | null;
  authorName: string;
  createdAt: string;
}

/** The client with the sensitive details; available on the day of the visit only. */
export interface ClientForVisit {
  client: ClientSummary;
  phone: string | null;
  accessInstructions: string | null;
  importantNotes: string | null;
}

export function toVisit(row: VisitRow): Visit {
  return {
    id: row.id,
    clientId: row.client_id,
    teamId: row.team_id,
    visitDate: row.visit_date,
    windowStart: row.window_start,
    windowEnd: row.window_end,
    durationMin: row.duration_min,
    instructions: row.instructions,
    tasks: parseTasks(row.tasks),
    sortOrder: row.sort_order,
    status: row.status,
    startedAt: row.started_at,
    endedAt: row.ended_at,
    version: row.version,
  };
}

export interface DayList {
  visits: Visit[];
  /** Clients of the visits that are not cancelled, by id. */
  clients: Record<string, ClientSummary>;
  published: boolean;
}

export interface ClientSummaryPayload {
  id: string;
  full_name: string;
  street_address: string;
  postal_code: string;
  city: string;
}

export function toClientSummary(c: ClientSummaryPayload): ClientSummary {
  return {
    id: c.id,
    fullName: c.full_name,
    streetAddress: c.street_address,
    postalCode: c.postal_code,
    city: c.city,
  };
}

interface DayPayload {
  visits: VisitRow[];
  clients: ClientSummaryPayload[];
  published: boolean;
}

/**
 * The signed-in employee's visits for today or tomorrow, in the order the supervisor set.
 * Every call is written to the access log by the database, a row per visit.
 */
export async function loadDay(date: string): Promise<DayList> {
  const { data, error } = await supabase.rpc('get_my_day', { p_date: date });
  if (error) throw error;
  const payload = data as unknown as DayPayload;

  const clients: Record<string, ClientSummary> = {};
  for (const c of payload.clients) clients[c.id] = toClientSummary(c);
  return { visits: payload.visits.map(toVisit), clients, published: payload.published };
}

export interface OwnVisit {
  visit: Visit;
  /** Name and address; null for a cancelled visit and for yesterday's visit. */
  client: ClientSummary | null;
  /** Task ids ticked in this visit's own documentation. */
  completedTasks: string[];
}

interface OwnVisitPayload {
  visit: VisitRow;
  client: ClientSummaryPayload | null;
  completed_tasks?: unknown;
}

/**
 * One of the employee's own visits, from yesterday to tomorrow, with the client's name and
 * address. The read is logged. Returns null when the database refuses (not yours, not
 * published, out of range).
 */
export async function loadOwnVisit(visitId: string): Promise<OwnVisit | null> {
  const { data, error } = await supabase.rpc('get_my_visit', { p_visit_id: visitId });
  if (error) {
    if (error.code === 'KO403') return null;
    throw error;
  }
  const payload = data as unknown as OwnVisitPayload;
  return {
    visit: toVisit(payload.visit),
    client: payload.client ? toClientSummary(payload.client) : null,
    completedTasks: parseCompletedTasks(payload.completed_tasks),
  };
}

/** The visit alone; see loadOwnVisit. */
export async function loadVisit(visitId: string): Promise<Visit | null> {
  const own = await loadOwnVisit(visitId);
  return own ? own.visit : null;
}

export interface ClientPayload {
  client: ClientSummaryPayload;
  details: {
    phone: string | null;
    access_instructions: string | null;
    important_notes: string | null;
  };
}

export function toClientForVisit(payload: ClientPayload): ClientForVisit {
  return {
    client: toClientSummary(payload.client),
    phone: payload.details.phone,
    accessInstructions: payload.details.access_instructions,
    importantNotes: payload.details.important_notes,
  };
}

/**
 * Client and sensitive details for one of the employee's own visits today. The read is
 * written to the access log. Documentation is no longer part of it: it lives in the
 * client menu (get_client_journal). Returns null when the database refuses (not today,
 * not published, not yours).
 */
export async function loadClientForVisit(visitId: string): Promise<ClientForVisit | null> {
  const { data, error } = await supabase.rpc('get_client_for_visit', { p_visit_id: visitId });
  if (error) {
    if (error.code === 'KO403') return null;
    throw error;
  }
  return toClientForVisit(data as unknown as ClientPayload);
}

/** start: planned -> in_progress, end: in_progress -> done. Returns the updated visit. */
export async function transitionVisit(visit: Visit, to: 'in_progress' | 'done'): Promise<Visit> {
  const { data, error } = await supabase.rpc('transition_visit', {
    p_visit_id: visit.id,
    p_to_status: to,
    p_expected_version: visit.version,
  });
  if (error) throw error;
  return toVisit(data);
}

export interface ShiftTimes {
  startsAt: string;
  endsAt: string;
}

/**
 * The employee's own shift on a day, or null when there is none. Shifts hold no client
 * data, so this reads the table directly (RLS: own rows only) and logs nothing.
 */
export async function loadShift(userId: string, date: string): Promise<ShiftTimes | null> {
  const { data, error } = await supabase
    .from('shifts')
    .select('starts_at, ends_at')
    .eq('user_id', userId)
    .eq('shift_date', date)
    .maybeSingle();
  if (error) throw error;
  return data ? { startsAt: data.starts_at, endsAt: data.ends_at } : null;
}

/** The name of the employee's team (RLS: teams of the own organisation). */
export async function loadTeamName(teamId: string | null): Promise<string | null> {
  if (!teamId) return null;
  const { data, error } = await supabase
    .from('teams')
    .select('name')
    .eq('id', teamId)
    .maybeSingle();
  if (error) throw error;
  return data?.name ?? null;
}

/**
 * Colleagues' visits in the employee's own team today (published list only).
 * The database returns a narrow set of columns: time, status, the colleague's name and
 * the client's NAME. Addresses, notes and documentation are not part of it.
 */
export async function loadTeamVisits(): Promise<TeamVisit[]> {
  const { data, error } = await supabase.rpc('get_team_visits');
  if (error) throw error;
  return (data ?? []).map((row) => ({
    visitId: row.visit_id,
    assigneeId: row.assignee_id,
    assigneeName: row.assignee_name,
    clientName: row.client_name,
    windowStart: row.window_start,
    windowEnd: row.window_end,
    durationMin: row.duration_min,
    status: row.status,
    sortOrder: row.sort_order,
  }));
}
