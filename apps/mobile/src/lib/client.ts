// The client menu: basics, calendar, journal, notes, incident reports, care plan,
// medications, risk assessment and attachments.
//
// Every function is a database call that checks access and writes the access log:
// a supervisor of the organisation, or an employee with a published visit to the client
// TODAY. Anyone else gets "not found", which these functions turn into null so the screen
// can say that the client's details show on the day of the visit.
import { attachmentUrl, parseCompletedTasks } from '@kotiohjaus/shared';
import type {
  AttachmentUrl,
  CarePlan,
  ClientAttachment,
  IncidentType,
  Medication,
  RiskAssessment,
  VisitStatus,
} from '@kotiohjaus/shared';
import { env } from './env';
import { supabase } from './supabase';
import { toClientForVisit } from './visits';
import type { ClientForVisit, ClientPayload, DocumentationEntry } from './visits';

/** The menu is closed: no visit to this client today. */
function isClosed(code: string | undefined): boolean {
  return code === 'KO404' || code === 'KO403';
}

export async function loadClientProfile(clientId: string): Promise<ClientForVisit | null> {
  const { data, error } = await supabase.rpc('get_client', { p_client_id: clientId });
  if (error) {
    if (isClosed(error.code)) return null;
    throw error;
  }
  return toClientForVisit(data as unknown as ClientPayload);
}

export interface CalendarEntry {
  visitId: string;
  visitDate: string;
  windowStart: string;
  windowEnd: string;
  durationMin: number;
  status: VisitStatus;
  /** False until the day's list is published; then nobody is named yet. */
  published: boolean;
  assigneeName: string | null;
  /** The signed-in employee's own visit. */
  mine: boolean;
}

interface CalendarPayload {
  visit_id: string;
  visit_date: string;
  window_start: string;
  window_end: string;
  duration_min: number;
  status: VisitStatus;
  published: boolean;
  assignee_name: string | null;
  mine: boolean | null;
}

export async function loadClientCalendar(clientId: string): Promise<CalendarEntry[] | null> {
  const { data, error } = await supabase.rpc('get_client_calendar', { p_client_id: clientId });
  if (error) {
    if (isClosed(error.code)) return null;
    throw error;
  }
  return (data as unknown as CalendarPayload[]).map((e) => ({
    visitId: e.visit_id,
    visitDate: e.visit_date,
    windowStart: e.window_start,
    windowEnd: e.window_end,
    durationMin: e.duration_min,
    status: e.status,
    published: e.published,
    assigneeName: e.assignee_name,
    mine: e.mine === true,
  }));
}

interface JournalPayload {
  id: string;
  body: string;
  completed_tasks: unknown;
  corrects_id: string | null;
  author_name: string;
  created_at: string;
}

/** The client's documentation from the last 30 days, newest first. */
export async function loadClientJournal(clientId: string): Promise<DocumentationEntry[] | null> {
  const { data, error } = await supabase.rpc('get_client_journal', { p_client_id: clientId });
  if (error) {
    if (isClosed(error.code)) return null;
    throw error;
  }
  return (data as unknown as JournalPayload[]).map((d) => ({
    id: d.id,
    body: d.body,
    completedTasks: parseCompletedTasks(d.completed_tasks),
    correctsId: d.corrects_id,
    authorName: d.author_name,
    createdAt: d.created_at,
  }));
}

export interface ClientNote {
  id: string;
  body: string;
  authorName: string;
  createdAt: string;
}

interface NotePayload {
  id: string;
  body: string;
  author_name: string;
  created_at: string;
}

/** Active notes ("muistilaput"), newest first. */
export async function loadClientNotes(clientId: string): Promise<ClientNote[] | null> {
  const { data, error } = await supabase.rpc('get_client_notes', { p_client_id: clientId });
  if (error) {
    if (isClosed(error.code)) return null;
    throw error;
  }
  return (data as unknown as NotePayload[]).map((n) => ({
    id: n.id,
    body: n.body,
    authorName: n.author_name,
    createdAt: n.created_at,
  }));
}

/** Adds a note. Throws on failure; the error's code says why (KO422: empty or too long). */
export async function addClientNote(clientId: string, body: string): Promise<void> {
  const { error } = await supabase.rpc('add_client_note', {
    p_client_id: clientId,
    p_body: body,
  });
  if (error) throw error;
}

export interface ClientIncident {
  id: string;
  type: IncidentType;
  message: string | null;
  createdAt: string;
  visitDate: string;
  reportedByName: string;
  resolvedAt: string | null;
  resolvedByName: string | null;
}

interface IncidentPayload {
  id: string;
  type: IncidentType;
  message: string | null;
  created_at: string;
  visit_date: string;
  reported_by_name: string;
  resolved_at: string | null;
  resolved_by_name: string | null;
}

/** Every incident report about the client from the last 30 days, newest first. */
export async function loadClientIncidents(clientId: string): Promise<ClientIncident[] | null> {
  const { data, error } = await supabase.rpc('get_client_incidents', { p_client_id: clientId });
  if (error) {
    if (isClosed(error.code)) return null;
    throw error;
  }
  return (data as unknown as IncidentPayload[]).map((i) => ({
    id: i.id,
    type: i.type,
    message: i.message,
    createdAt: i.created_at,
    visitDate: i.visit_date,
    reportedByName: i.reported_by_name,
    resolvedAt: i.resolved_at,
    resolvedByName: i.resolved_by_name,
  }));
}

// ---------------------------------------------------------------------------
// Phase 2: care plan, medications, risk assessment, attachments. Read-only here;
// supervisors edit them in the web app.
// ---------------------------------------------------------------------------

/** Wrapped, because a client without a plan is not the same as a closed menu. */
export async function loadClientCarePlan(
  clientId: string,
): Promise<{ plan: CarePlan | null } | null> {
  const { data, error } = await supabase.rpc('get_client_care_plan', { p_client_id: clientId });
  if (error) {
    if (isClosed(error.code)) return null;
    throw error;
  }
  return { plan: data as unknown as CarePlan | null };
}

/** Current medications: regular ones first, then "tarvittaessa". */
export async function loadClientMedications(clientId: string): Promise<Medication[] | null> {
  const { data, error } = await supabase.rpc('get_client_medications', { p_client_id: clientId });
  if (error) {
    if (isClosed(error.code)) return null;
    throw error;
  }
  return data as unknown as Medication[];
}

export async function loadClientRisks(
  clientId: string,
): Promise<{ assessment: RiskAssessment | null } | null> {
  const { data, error } = await supabase.rpc('get_client_risks', { p_client_id: clientId });
  if (error) {
    if (isClosed(error.code)) return null;
    throw error;
  }
  return { assessment: data as unknown as RiskAssessment | null };
}

export async function loadClientAttachments(clientId: string): Promise<ClientAttachment[] | null> {
  const { data, error } = await supabase.rpc('get_client_attachments', { p_client_id: clientId });
  if (error) {
    if (isClosed(error.code)) return null;
    throw error;
  }
  return data as unknown as ClientAttachment[];
}

/**
 * A link to one attachment, valid for 60 seconds. The attachment-url function checks
 * access and logs the opening before it signs anything. Throws when refused or offline.
 */
export async function openAttachmentUrl(attachmentId: string): Promise<string> {
  const { data, error } = await supabase.functions.invoke<AttachmentUrl>('attachment-url', {
    body: { attachment_id: attachmentId },
  });
  if (error || !data) throw error ?? new Error('attachment-url returned nothing');
  return attachmentUrl(env.supabaseUrl, data.path);
}
