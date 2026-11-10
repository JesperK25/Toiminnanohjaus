import { isActiveStatus } from '../domain';
import type { BoardVisit, ShiftInfo } from './types';

export type WorkloadLevel = 'ok' | 'high' | 'over';

export interface Workload {
  /** Sum of the durations of the active visits, in minutes. */
  totalMin: number;
  /** Length of the shift in minutes; 0 when there is no shift. */
  shiftMin: number;
  /** totalMin / shiftMin. Infinity when there is work but no shift. */
  ratio: number;
  level: WorkloadLevel;
}

/** At or above this share of the shift the workload is shown as "high". */
export const HIGH_WORKLOAD_RATIO = 0.85;

/**
 * Workload of one employee's column. Cancelled and missed visits do not count.
 * Travel time is not modelled (route optimisation is out of scope).
 */
export function calculateWorkload(
  visits: readonly Pick<BoardVisit, 'durationMin' | 'status'>[],
  shift: Pick<ShiftInfo, 'startsAt' | 'endsAt'> | null,
): Workload {
  const totalMin = visits
    .filter((v) => isActiveStatus(v.status))
    .reduce((sum, v) => sum + v.durationMin, 0);

  const shiftMin = shift
    ? Math.max(
        0,
        Math.round((new Date(shift.endsAt).getTime() - new Date(shift.startsAt).getTime()) / 60000),
      )
    : 0;

  let ratio: number;
  if (shiftMin > 0) ratio = totalMin / shiftMin;
  else ratio = totalMin > 0 ? Number.POSITIVE_INFINITY : 0;

  let level: WorkloadLevel = 'ok';
  if (ratio > 1) level = 'over';
  else if (ratio >= HIGH_WORKLOAD_RATIO) level = 'high';

  return { totalMin, shiftMin, ratio, level };
}
