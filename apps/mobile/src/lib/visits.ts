// Data access for the employee app. Everything goes through RLS:
//  - visits: only the employee's own visits on PUBLISHED lists,
//  - clients: only on the day of a published visit,
//  - sensitive details and documentation: only through get_client_for_visit, which
//    also writes the access log.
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

export interface ClientForVisit {
  client: ClientSummary;
  phone: string | null;
  accessInstructions: string | null;
  importantNotes: string | null;
  documentation: DocumentationEntry[];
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
  /** Empty for a future day: client data unlocks on the day of the visit. */
  clients: Record<string, ClientSummary>;
  published: boolean;
}

/** The signed-in employee's visits for one day, in the order the supervisor set. */
export async function loadDay(userId: string, date: string): Promise<DayList> {
  const { data: rows, error } = await supabase
    .from('visits')
    .select('*')
    .eq('assigned_to', userId)
    .eq('visit_date', date)
    .order('sort_order');
  if (error) throw error;

  const visits = (rows ?? []).map(toVisit);
  const clients: Record<string, ClientSummary> = {};
  const clientIds = [...new Set(visits.map((v) => v.clientId))];
  if (clientIds.length > 0) {
    const { data: clientRows } = await supabase
      .from('clients')
      .select('id, full_name, street_address, postal_code, city')
      .in('id', clientIds);
    for (const c of clientRows ?? []) {
      clients[c.id] = {
        id: c.id,
        fullName: c.full_name,
        streetAddress: c.street_address,
        postalCode: c.postal_code,
        city: c.city,
      };
    }
  }

  // With no visible visit we cannot tell "nothing for you" from "not published yet"
  // through the visits table, so ask the publication table (readable by all staff).
  let published = visits.length > 0;
  if (!published) {
    const { count } = await supabase
      .from('list_publications')
      .select('*', { count: 'exact', head: true })
      .eq('visit_date', date);
    published = (count ?? 0) > 0;
  }

  return { visits, clients, published };
}

export async function loadVisit(visitId: string): Promise<Visit | null> {
  const { data, error } = await supabase.from('visits').select('*').eq('id', visitId).maybeSingle();
  if (error) throw error;
  return data ? toVisit(data) : null;
}

interface ClientForVisitPayload {
  client: {
    id: string;
    full_name: string;
    street_address: string;
    postal_code: string;
    city: string;
  };
  details: {
    phone: string | null;
    access_instructions: string | null;
    important_notes: string | null;
  };
  documentation: {
    id: string;
    body: string;
    completed_tasks: unknown;
    corrects_id: string | null;
    author_name: string;
    created_at: string;
  }[];
}

/**
 * Client, sensitive details and the last 7 days of documentation for one of the
 * employee's own visits today. Every call is written to the access log by the database.
 * Returns null when the database refuses (not today, not published, not yours).
 */
export async function loadClientForVisit(visitId: string): Promise<ClientForVisit | null> {
  const { data, error } = await supabase.rpc('get_client_for_visit', { p_visit_id: visitId });
  if (error) {
    if (error.code === 'KO403') return null;
    throw error;
  }
  const payload = data as unknown as ClientForVisitPayload;
  return {
    client: {
      id: payload.client.id,
      fullName: payload.client.full_name,
      streetAddress: payload.client.street_address,
      postalCode: payload.client.postal_code,
      city: payload.client.city,
    },
    phone: payload.details.phone,
    accessInstructions: payload.details.access_instructions,
    importantNotes: payload.details.important_notes,
    documentation: payload.documentation.map((d) => ({
      id: d.id,
      body: d.body,
      completedTasks: parseCompletedTasks(d.completed_tasks),
      correctsId: d.corrects_id,
      authorName: d.author_name,
      createdAt: d.created_at,
    })),
  };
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
