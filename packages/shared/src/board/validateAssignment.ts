import { isActiveStatus } from '../domain';
import type { BoardVisit, ShiftInfo } from './types';

export type AssignmentWarning =
  | 'overlap'
  | 'missing_qualification'
  | 'exceeds_shift'
  | 'outside_shift'
  | 'not_on_shift'
  | 'missing_instructions';

function ms(iso: string): number {
  return new Date(iso).getTime();
}

/** True when the visit has neither free-text instructions nor a task list. */
export function hasMissingInstructions(visit: Pick<BoardVisit, 'instructions' | 'tasks'>): boolean {
  return (visit.instructions ?? '').trim() === '' && visit.tasks.length === 0;
}

/**
 * Warnings for having `visit` in an employee's column. Warnings never block a move;
 * the supervisor decides.
 *
 * - `overlap`: the time window intersects another active visit in the column.
 * - `missing_qualification`: the visit requires a qualification the employee lacks.
 * - `exceeds_shift`: the column's total duration is longer than the shift.
 * - `outside_shift`: the time window is not inside the shift.
 * - `not_on_shift`: the employee has no shift that day (`shift` is null).
 * - `missing_instructions`: no instructions and no tasks.
 *
 * `columnVisits` may or may not include `visit` itself. Cancelled and missed visits
 * are ignored. Travel time is not modelled (route optimisation is out of scope).
 */
export function validateAssignment(
  visit: BoardVisit,
  columnVisits: readonly BoardVisit[],
  shift: ShiftInfo | null,
  employeeQualificationIds: readonly string[],
): AssignmentWarning[] {
  const warnings: AssignmentWarning[] = [];
  const active = isActiveStatus(visit.status);
  const others = columnVisits.filter((v) => v.id !== visit.id && isActiveStatus(v.status));

  if (active) {
    const start = ms(visit.windowStart);
    const end = ms(visit.windowEnd);
    if (others.some((o) => start < ms(o.windowEnd) && ms(o.windowStart) < end)) {
      warnings.push('overlap');
    }
  }

  if (
    visit.requiredQualificationId !== null &&
    !employeeQualificationIds.includes(visit.requiredQualificationId)
  ) {
    warnings.push('missing_qualification');
  }

  if (shift === null) {
    warnings.push('not_on_shift');
  } else if (active) {
    const shiftMin = (ms(shift.endsAt) - ms(shift.startsAt)) / 60000;
    const totalMin = others.reduce((sum, o) => sum + o.durationMin, visit.durationMin);
    if (totalMin > shiftMin) warnings.push('exceeds_shift');

    if (ms(visit.windowStart) < ms(shift.startsAt) || ms(visit.windowEnd) > ms(shift.endsAt)) {
      warnings.push('outside_shift');
    }
  }

  if (hasMissingInstructions(visit)) warnings.push('missing_instructions');

  return warnings;
}
