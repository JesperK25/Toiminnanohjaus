/**
 * Date helpers. "Today", weekdays and clock times always mean Europe/Helsinki,
 * whatever the device or server time zone is. Calendar days are 'YYYY-MM-DD' strings.
 */
import { TIME_ZONE } from './domain';

type Instant = Date | string | number;

const partsFormatter = new Intl.DateTimeFormat('en-CA', {
  timeZone: TIME_ZONE,
  year: 'numeric',
  month: '2-digit',
  day: '2-digit',
  hour: '2-digit',
  minute: '2-digit',
  second: '2-digit',
  hourCycle: 'h23',
});

interface LocalParts {
  year: number;
  month: number;
  day: number;
  hour: number;
  minute: number;
  second: number;
}

function toDate(instant: Instant): Date {
  return instant instanceof Date ? instant : new Date(instant);
}

function localParts(instant: Instant): LocalParts {
  const out: Record<string, number> = {};
  for (const part of partsFormatter.formatToParts(toDate(instant))) {
    if (part.type !== 'literal') out[part.type] = Number(part.value);
  }
  return {
    year: out.year ?? 0,
    month: out.month ?? 0,
    day: out.day ?? 0,
    hour: out.hour ?? 0,
    minute: out.minute ?? 0,
    second: out.second ?? 0,
  };
}

function pad(n: number, width = 2): string {
  return String(n).padStart(width, '0');
}

const DATE_RE = /^(\d{4})-(\d{2})-(\d{2})$/;
const TIME_RE = /^([01]\d|2[0-3]):([0-5]\d)$/;

/** True for a real calendar day in 'YYYY-MM-DD' form. */
export function isValidDateString(value: string): boolean {
  const m = DATE_RE.exec(value);
  if (!m) return false;
  const [y, mo, d] = [Number(m[1]), Number(m[2]), Number(m[3])];
  const date = new Date(Date.UTC(y, mo - 1, d));
  return date.getUTCFullYear() === y && date.getUTCMonth() === mo - 1 && date.getUTCDate() === d;
}

/** True for 'HH:mm' (24 h). */
export function isValidTimeString(value: string): boolean {
  return TIME_RE.test(value);
}

/** The Helsinki calendar day of an instant (default: now). */
export function helsinkiDate(instant: Instant = new Date()): string {
  const p = localParts(instant);
  return `${pad(p.year, 4)}-${pad(p.month)}-${pad(p.day)}`;
}

/** The Helsinki clock time of an instant as 'HH:mm'. */
export function helsinkiTime(instant: Instant): string {
  const p = localParts(instant);
  return `${pad(p.hour)}:${pad(p.minute)}`;
}

/** 'HH:mm–HH:mm' in Helsinki time. */
export function helsinkiTimeRange(start: Instant, end: Instant): string {
  return `${helsinkiTime(start)}–${helsinkiTime(end)}`;
}

/** Adds whole calendar days to a 'YYYY-MM-DD' string. */
export function addDays(date: string, days: number): string {
  const m = DATE_RE.exec(date);
  if (!m) throw new Error(`Invalid date: ${date}`);
  const d = new Date(Date.UTC(Number(m[1]), Number(m[2]) - 1, Number(m[3]) + days));
  return `${pad(d.getUTCFullYear(), 4)}-${pad(d.getUTCMonth() + 1)}-${pad(d.getUTCDate())}`;
}

/** ISO weekday of a calendar day: 1 = Monday … 7 = Sunday. */
export function isoWeekday(date: string): number {
  const m = DATE_RE.exec(date);
  if (!m) throw new Error(`Invalid date: ${date}`);
  const day = new Date(Date.UTC(Number(m[1]), Number(m[2]) - 1, Number(m[3]))).getUTCDay();
  return day === 0 ? 7 : day;
}

const WEEKDAYS_FI = ['ma', 'ti', 'ke', 'to', 'pe', 'la', 'su'] as const;

/** Finnish display form of a calendar day, e.g. 'ti 10.11.2026'. */
export function formatDateFi(date: string): string {
  const m = DATE_RE.exec(date);
  if (!m) throw new Error(`Invalid date: ${date}`);
  const weekday = WEEKDAYS_FI[isoWeekday(date) - 1];
  return `${weekday} ${Number(m[3])}.${Number(m[2])}.${m[1]}`;
}

const WEEKDAY_NAMES_FI = [
  'maanantai',
  'tiistai',
  'keskiviikko',
  'torstai',
  'perjantai',
  'lauantai',
  'sunnuntai',
] as const;

// Partitive, as used after a day number: '16. joulukuuta'.
const MONTH_NAMES_FI = [
  'tammikuuta',
  'helmikuuta',
  'maaliskuuta',
  'huhtikuuta',
  'toukokuuta',
  'kesäkuuta',
  'heinäkuuta',
  'elokuuta',
  'syyskuuta',
  'lokakuuta',
  'marraskuuta',
  'joulukuuta',
] as const;

/** Long Finnish form of a calendar day, e.g. 'keskiviikko 16. joulukuuta'. */
export function formatLongDateFi(date: string): string {
  const m = DATE_RE.exec(date);
  if (!m || !isValidDateString(date)) throw new Error(`Invalid date: ${date}`);
  const weekday = WEEKDAY_NAMES_FI[isoWeekday(date) - 1];
  const month = MONTH_NAMES_FI[Number(m[2]) - 1];
  return `${weekday} ${Number(m[3])}. ${month}`;
}

/** Finnish display form of an instant, e.g. '10.11.2026 klo 08:30'. */
export function formatDateTimeFi(instant: Instant): string {
  const p = localParts(instant);
  return `${p.day}.${p.month}.${p.year} klo ${pad(p.hour)}:${pad(p.minute)}`;
}

/** Offset of Helsinki local time from UTC at the given instant, in minutes (120 or 180). */
function offsetMinutesAt(utcMs: number): number {
  const p = localParts(utcMs);
  const asUtc = Date.UTC(p.year, p.month - 1, p.day, p.hour, p.minute, p.second);
  return Math.round((asUtc - Math.floor(utcMs / 1000) * 1000) / 60000);
}

/**
 * Converts a Helsinki wall-clock time to an absolute instant (ISO string, UTC).
 * A time that does not exist (spring DST gap) maps to the instant one hour later,
 * the same way Postgres resolves it.
 */
export function helsinkiLocalToInstant(date: string, time: string): string {
  const dm = DATE_RE.exec(date);
  const tm = TIME_RE.exec(time);
  if (!dm || !tm || !isValidDateString(date)) {
    throw new Error(`Invalid local date/time: ${date} ${time}`);
  }
  const wallAsUtc = Date.UTC(
    Number(dm[1]),
    Number(dm[2]) - 1,
    Number(dm[3]),
    Number(tm[1]),
    Number(tm[2]),
  );
  // First guess with the offset that is valid just before the wall time, then correct once.
  const firstOffset = offsetMinutesAt(wallAsUtc - 3 * 3600_000);
  let utc = wallAsUtc - firstOffset * 60_000;
  const secondOffset = offsetMinutesAt(utc);
  if (secondOffset !== firstOffset) {
    const corrected = wallAsUtc - secondOffset * 60_000;
    // Keep the correction only if it is self-consistent (it is not inside the DST gap).
    if (offsetMinutesAt(corrected) === secondOffset) utc = corrected;
  }
  return new Date(utc).toISOString();
}

/** Whole minutes from a to b (negative when b is earlier). */
export function minutesBetween(a: Instant, b: Instant): number {
  return Math.round((toDate(b).getTime() - toDate(a).getTime()) / 60000);
}
