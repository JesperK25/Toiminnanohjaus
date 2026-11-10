import type { BoardVisit } from './types';

/** What we need to know about the same weekday one week earlier. */
export interface PreviousWeekVisit {
  planId: string | null;
  assignedTo: string | null;
  sortOrder: number;
}

/** One item of the `bulk_assign` RPC. */
export interface BulkAssignItem {
  visitId: string;
  assignee: string;
  expectedVersion: number;
}

/**
 * Plans "copy previous week" for one team's day.
 *
 * - Visits are matched by `planId` (extra visits without a plan are never copied).
 * - A visit goes to the same employee as a week ago, but only if that employee is on shift today.
 * - Only visits that are currently UNASSIGNED and still planned are touched, so existing work
 *   is never overwritten. Everything else stays where it is.
 * - Each employee's copied visits keep the relative order they had a week ago.
 *
 * Returns the items for `bulk_assign`, which appends them to each employee's column in order.
 */
export function copyPreviousWeek(
  current: readonly BoardVisit[],
  previousWeek: readonly PreviousWeekVisit[],
  onShiftUserIds: readonly string[],
): BulkAssignItem[] {
  const onShift = new Set(onShiftUserIds);

  const previousByPlan = new Map<string, PreviousWeekVisit>();
  for (const prev of previousWeek) {
    if (prev.planId !== null && prev.assignedTo !== null && !previousByPlan.has(prev.planId)) {
      previousByPlan.set(prev.planId, prev);
    }
  }

  const planned: { item: BulkAssignItem; previousOrder: number; windowStart: string }[] = [];
  for (const visit of current) {
    if (visit.assignedTo !== null || visit.status !== 'planned' || visit.planId === null) continue;
    const prev = previousByPlan.get(visit.planId);
    if (!prev || prev.assignedTo === null || !onShift.has(prev.assignedTo)) continue;
    planned.push({
      item: { visitId: visit.id, assignee: prev.assignedTo, expectedVersion: visit.version },
      previousOrder: prev.sortOrder,
      windowStart: visit.windowStart,
    });
  }

  return planned
    .sort(
      (a, b) =>
        a.item.assignee.localeCompare(b.item.assignee) ||
        a.previousOrder - b.previousOrder ||
        a.windowStart.localeCompare(b.windowStart) ||
        a.item.visitId.localeCompare(b.item.visitId),
    )
    .map((p) => p.item);
}
