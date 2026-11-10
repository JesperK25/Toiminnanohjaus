/** Small handwritten validators (no schema library needed for this little). */
import type { VisitTask } from './domain';

export const OTP_LENGTH = 6;
export const DOCUMENTATION_MAX_LENGTH = 5000;
export const INCIDENT_MESSAGE_MAX_LENGTH = 500;
export const ANNOUNCEMENT_MAX_LENGTH = 2000;

/**
 * Normalises a phone number to E.164 ('+358401234567').
 * Accepts spaces, dashes and parentheses, an international number with + or 00,
 * and a Finnish national number starting with 0. Returns null when it cannot be a phone number.
 */
export function normalizePhone(input: string): string | null {
  let value = input.replace(/[\s\-().]/g, '');
  if (value.startsWith('00')) value = `+${value.slice(2)}`;
  else if (/^0\d/.test(value)) value = `+358${value.slice(1)}`;
  return /^\+[1-9]\d{6,14}$/.test(value) ? value : null;
}

export function isValidOtp(code: string): boolean {
  return new RegExp(`^\\d{${OTP_LENGTH}}$`).test(code);
}

export type TextProblem = 'empty' | 'too_long';

function checkText(value: string, max: number, required: boolean): TextProblem | null {
  const trimmed = value.trim();
  if (trimmed === '') return required ? 'empty' : null;
  return trimmed.length > max ? 'too_long' : null;
}

export function validateDocumentationBody(body: string): TextProblem | null {
  return checkText(body, DOCUMENTATION_MAX_LENGTH, true);
}

export function validateIncidentMessage(message: string): TextProblem | null {
  return checkText(message, INCIDENT_MESSAGE_MAX_LENGTH, false);
}

export function validateAnnouncementBody(body: string): TextProblem | null {
  return checkText(body, ANNOUNCEMENT_MAX_LENGTH, true);
}

/** Type guard for the `tasks` jsonb column: [{ id, label }] with non-empty strings. */
export function isTaskList(value: unknown): value is VisitTask[] {
  return (
    Array.isArray(value) &&
    value.every(
      (item) =>
        typeof item === 'object' &&
        item !== null &&
        typeof (item as VisitTask).id === 'string' &&
        (item as VisitTask).id !== '' &&
        typeof (item as VisitTask).label === 'string' &&
        (item as VisitTask).label.trim() !== '',
    )
  );
}

/** Reads a `tasks` jsonb value defensively; anything malformed becomes an empty list. */
export function parseTasks(value: unknown): VisitTask[] {
  return isTaskList(value) ? value.map((t) => ({ id: t.id, label: t.label })) : [];
}

/** Reads a `completed_tasks` jsonb value (array of task ids). */
export function parseCompletedTasks(value: unknown): string[] {
  return Array.isArray(value) ? value.filter((v): v is string => typeof v === 'string') : [];
}
