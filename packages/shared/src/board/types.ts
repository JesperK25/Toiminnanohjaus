import type { VisitStatus, VisitTask } from '../domain';

/** Column id of the unassigned column. Every other column id is an employee's user id. */
export const UNASSIGNED = 'unassigned';

export type ColumnId = string;

export interface BoardVisit {
  id: string;
  clientId: string;
  clientName: string;
  planId: string | null;
  /** ISO instants. */
  windowStart: string;
  windowEnd: string;
  durationMin: number;
  requiredQualificationId: string | null;
  instructions: string | null;
  tasks: VisitTask[];
  assignedTo: string | null;
  sortOrder: number;
  status: VisitStatus;
  version: number;
}

export interface Board {
  /** Ordered visit ids per column. Always contains the UNASSIGNED column. */
  columns: Record<ColumnId, string[]>;
  visits: Record<string, BoardVisit>;
}

export interface ShiftInfo {
  userId: string;
  /** ISO instants. */
  startsAt: string;
  endsAt: string;
}

export function columnOf(visit: Pick<BoardVisit, 'assignedTo'>): ColumnId {
  return visit.assignedTo ?? UNASSIGNED;
}

/** Order of the unassigned column: by time window, then client name, then id. */
export function compareByWindow(a: BoardVisit, b: BoardVisit): number {
  return (
    a.windowStart.localeCompare(b.windowStart) ||
    a.windowEnd.localeCompare(b.windowEnd) ||
    a.clientName.localeCompare(b.clientName, 'fi') ||
    a.id.localeCompare(b.id)
  );
}
