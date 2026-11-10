/** Domain types shared by the web app, the mobile app and the tests. */

export const TIME_ZONE = 'Europe/Helsinki';

export type StaffRole = 'supervisor' | 'employee';
export type VisitStatus = 'planned' | 'in_progress' | 'done' | 'cancelled' | 'missed';
export type IncidentType = 'no_answer' | 'need_help' | 'other';

export interface VisitTask {
  id: string;
  label: string;
}

/** Statuses that no longer take up an employee's time on the board. */
export const INACTIVE_STATUSES: readonly VisitStatus[] = ['cancelled', 'missed'];

export function isActiveStatus(status: VisitStatus): boolean {
  return !INACTIVE_STATUSES.includes(status);
}

/**
 * SQLSTATE codes raised by the database RPCs. Clients read them from `error.code`.
 * Keep in sync with supabase/migrations/*_rpcs.sql.
 */
export const ErrorCode = {
  NotStaff: 'KO401',
  Forbidden: 'KO403',
  NotFound: 'KO404',
  AppendOnly: 'KO405',
  VersionConflict: 'KO409',
  Invalid: 'KO422',
} as const;

export type ErrorCodeValue = (typeof ErrorCode)[keyof typeof ErrorCode];

/** Returns the `code` of a PostgREST / Supabase error, or null. */
export function errorCodeOf(error: unknown): string | null {
  if (typeof error === 'object' && error !== null && 'code' in error) {
    const code = (error as { code: unknown }).code;
    return typeof code === 'string' ? code : null;
  }
  return null;
}

export function isVersionConflict(error: unknown): boolean {
  return errorCodeOf(error) === ErrorCode.VersionConflict;
}
