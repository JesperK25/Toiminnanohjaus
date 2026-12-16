// The summary at the top of the employee's day: how many visits are done, planned versus
// reported time, and what comes next. Pure functions, free of native imports, so they are
// unit-tested.
import type { VisitStatus } from '@kotiohjaus/shared';

/** The part of a visit the summary needs. Visits come in the supervisor's order. */
export interface SummaryVisit {
  id: string;
  status: VisitStatus;
  durationMin: number;
  windowStart: string;
  startedAt: string | null;
  endedAt: string | null;
}

export type DayState =
  /** Nothing on the list. */
  | 'empty'
  /** A visit is going on right now. */
  | 'inProgress'
  /** Visits are still to come; `next` is the first of them. */
  | 'upcoming'
  /** Every visit is done. */
  | 'allDone'
  /** Nothing left to do, but not every visit was done (some were marked missed). */
  | 'finished';

export interface DaySummary<T extends SummaryVisit = SummaryVisit> {
  /** Visits that count: everything except cancelled ones. */
  total: number;
  done: number;
  /** Sum of the planned durations of the visits that count, in minutes. */
  plannedMin: number;
  /** Sum of the reported durations (start to end) of the done visits, in minutes. */
  reportedMin: number;
  current: T | null;
  next: T | null;
  state: DayState;
}

function minutes(from: string, to: string): number {
  return Math.max(0, Math.round((Date.parse(to) - Date.parse(from)) / 60000));
}

export function summarizeDay<T extends SummaryVisit>(visits: readonly T[]): DaySummary<T> {
  const counted = visits.filter((v) => v.status !== 'cancelled');
  const done = counted.filter((v) => v.status === 'done');
  const current = counted.find((v) => v.status === 'in_progress') ?? null;
  const next = counted.find((v) => v.status === 'planned') ?? null;

  let state: DayState;
  if (counted.length === 0) state = 'empty';
  else if (current) state = 'inProgress';
  else if (next) state = 'upcoming';
  else if (done.length === counted.length) state = 'allDone';
  else state = 'finished';

  return {
    total: counted.length,
    done: done.length,
    plannedMin: counted.reduce((sum, v) => sum + v.durationMin, 0),
    reportedMin: done.reduce(
      (sum, v) => sum + (v.startedAt && v.endedAt ? minutes(v.startedAt, v.endedAt) : 0),
      0,
    ),
    current,
    next,
    state,
  };
}

/** '45 min', '1 h', '6 h 58 min'. */
export function formatDurationFi(totalMin: number): string {
  const safe = Math.max(0, Math.round(totalMin));
  const hours = Math.floor(safe / 60);
  const mins = safe % 60;
  if (hours === 0) return `${mins} min`;
  if (mins === 0) return `${hours} h`;
  return `${hours} h ${mins} min`;
}

export interface TaskProgress {
  done: number;
  total: number;
  allDone: boolean;
}

/** How many of a visit's tasks are ticked. Ids that are not on the task list do not count. */
export function taskProgress(
  tasks: readonly { id: string }[],
  completedIds: readonly string[],
): TaskProgress {
  const ticked = new Set(completedIds);
  const done = tasks.filter((t) => ticked.has(t.id)).length;
  return { done, total: tasks.length, allDone: tasks.length > 0 && done === tasks.length };
}

/** Up to two initials for an avatar: 'Helmi Saarinen' -> 'HS'. */
export function initials(name: string): string {
  const parts = name
    .trim()
    .split(/\s+/)
    .filter((p) => p !== '');
  if (parts.length === 0) return '?';
  const first = parts[0]!.charAt(0);
  const last = parts.length > 1 ? parts[parts.length - 1]!.charAt(0) : '';
  return `${first}${last}`.toLocaleUpperCase('fi-FI');
}
