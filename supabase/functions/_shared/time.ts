// Helsinki date/time formatting for notification texts.

const TIME_ZONE = 'Europe/Helsinki';

const dateFormatter = new Intl.DateTimeFormat('en-CA', {
  timeZone: TIME_ZONE,
  year: 'numeric',
  month: '2-digit',
  day: '2-digit',
});

const timeFormatter = new Intl.DateTimeFormat('en-GB', {
  timeZone: TIME_ZONE,
  hour: '2-digit',
  minute: '2-digit',
  hourCycle: 'h23',
});

/** 'YYYY-MM-DD' in Helsinki. */
export function helsinkiDate(instant: Date = new Date()): string {
  return dateFormatter.format(instant);
}

/** 'HH:mm' in Helsinki. */
export function helsinkiTime(instant: Date | string): string {
  return timeFormatter.format(typeof instant === 'string' ? new Date(instant) : instant);
}

function addDays(date: string, days: number): string {
  const [y, m, d] = date.split('-').map(Number);
  return new Date(Date.UTC(y, m - 1, d + days)).toISOString().slice(0, 10);
}

/** 'tälle päivälle', 'huomiselle' or '12.11.' for use in a sentence. */
export function dayPhraseAllative(date: string): string {
  const today = helsinkiDate();
  if (date === today) return 'tälle päivälle';
  if (date === addDays(today, 1)) return 'huomiselle';
  const [, m, d] = date.split('-').map(Number);
  return `päivälle ${d}.${m}.`;
}

/** '' for today, otherwise ' huomenna' or ' 12.11.' (with a leading space). */
export function daySuffix(date: string): string {
  const today = helsinkiDate();
  if (date === today) return '';
  if (date === addDays(today, 1)) return ' huomenna';
  const [, m, d] = date.split('-').map(Number);
  return ` ${d}.${m}.`;
}
