import {
  addDays,
  formatDateFi,
  formatDateTimeFi,
  formatLongDateFi,
  helsinkiDate,
  helsinkiLocalToInstant,
  helsinkiTime,
  helsinkiTimeRange,
  isValidDateString,
  isValidTimeString,
  isoWeekday,
  minutesBetween,
} from './dates';
import { errorCodeOf, isVersionConflict } from './domain';
import {
  isTaskList,
  isValidOtp,
  normalizePhone,
  parseCompletedTasks,
  parseTasks,
  validateDocumentationBody,
  validateIncidentMessage,
} from './validation';

describe('Helsinki dates', () => {
  it('uses the Helsinki calendar day, not UTC', () => {
    // 22:30 UTC in winter is already 00:30 the next day in Helsinki (UTC+2).
    expect(helsinkiDate('2026-11-10T22:30:00Z')).toBe('2026-11-11');
    expect(helsinkiDate('2026-11-10T21:59:00Z')).toBe('2026-11-10');
    // In summer the offset is UTC+3.
    expect(helsinkiDate('2026-06-30T21:30:00Z')).toBe('2026-07-01');
  });

  it('formats clock times in Helsinki time', () => {
    expect(helsinkiTime('2026-11-10T06:05:00Z')).toBe('08:05');
    expect(helsinkiTime('2026-07-10T06:05:00Z')).toBe('09:05');
    expect(helsinkiTimeRange('2026-11-10T06:00:00Z', '2026-11-10T06:45:00Z')).toBe('08:00–08:45');
    expect(helsinkiTime('2026-11-10T22:00:00Z')).toBe('00:00');
  });

  it('adds days across month, year and DST boundaries', () => {
    expect(addDays('2026-11-30', 1)).toBe('2026-12-01');
    expect(addDays('2026-12-31', 1)).toBe('2027-01-01');
    expect(addDays('2027-03-28', 1)).toBe('2027-03-29');
    expect(addDays('2026-11-10', -7)).toBe('2026-11-03');
    expect(addDays('2028-02-28', 1)).toBe('2028-02-29');
  });

  it('knows ISO weekdays and Finnish formatting', () => {
    expect(isoWeekday('2026-11-10')).toBe(2); // Tuesday
    expect(isoWeekday('2026-11-15')).toBe(7); // Sunday
    expect(formatDateFi('2026-11-10')).toBe('ti 10.11.2026');
    expect(formatLongDateFi('2026-12-16')).toBe('keskiviikko 16. joulukuuta');
    expect(formatLongDateFi('2027-01-03')).toBe('sunnuntai 3. tammikuuta');
    expect(formatLongDateFi('2027-07-05')).toBe('maanantai 5. heinäkuuta');
    expect(() => formatLongDateFi('2026-02-30')).toThrow();
    expect(formatDateTimeFi('2026-11-10T06:05:00Z')).toBe('10.11.2026 klo 08:05');
  });

  it('validates date and time strings', () => {
    expect(isValidDateString('2026-02-28')).toBe(true);
    expect(isValidDateString('2026-02-30')).toBe(false);
    expect(isValidDateString('10.11.2026')).toBe(false);
    expect(isValidTimeString('07:30')).toBe(true);
    expect(isValidTimeString('24:00')).toBe(false);
    expect(isValidTimeString('7:30')).toBe(false);
  });

  it('converts Helsinki wall-clock time to an instant in winter and summer', () => {
    expect(helsinkiLocalToInstant('2026-11-10', '08:00')).toBe('2026-11-10T06:00:00.000Z');
    expect(helsinkiLocalToInstant('2026-07-10', '08:00')).toBe('2026-07-10T05:00:00.000Z');
    expect(helsinkiLocalToInstant('2026-11-10', '00:00')).toBe('2026-11-09T22:00:00.000Z');
  });

  it('handles the DST change days', () => {
    // 2027-03-28: clocks go 03:00 -> 04:00. 2027-10-31: clocks go 04:00 -> 03:00.
    expect(helsinkiLocalToInstant('2027-03-28', '02:30')).toBe('2027-03-28T00:30:00.000Z');
    expect(helsinkiLocalToInstant('2027-03-28', '08:00')).toBe('2027-03-28T05:00:00.000Z');
    expect(helsinkiLocalToInstant('2027-10-31', '08:00')).toBe('2027-10-31T06:00:00.000Z');
    // 03:30 does not exist on the spring day; like Postgres, it lands one hour later (04:30).
    expect(helsinkiTime(helsinkiLocalToInstant('2027-03-28', '03:30'))).toBe('04:30');
    // Round trip on ordinary times.
    for (const time of ['00:15', '07:30', '12:00', '23:45']) {
      expect(helsinkiTime(helsinkiLocalToInstant('2027-10-31', time))).toBe(time);
      expect(helsinkiDate(helsinkiLocalToInstant('2027-10-31', time))).toBe('2027-10-31');
    }
  });

  it('rejects malformed input', () => {
    expect(() => helsinkiLocalToInstant('2026-13-01', '08:00')).toThrow();
    expect(() => helsinkiLocalToInstant('2026-11-10', '8')).toThrow();
    expect(() => addDays('nope', 1)).toThrow();
  });

  it('counts minutes between instants', () => {
    expect(minutesBetween('2026-11-10T06:00:00Z', '2026-11-10T06:45:00Z')).toBe(45);
    expect(minutesBetween('2026-11-10T06:45:00Z', '2026-11-10T06:00:00Z')).toBe(-45);
  });
});

describe('validation', () => {
  it('normalises phone numbers to E.164', () => {
    expect(normalizePhone('+358 40 123 4567')).toBe('+358401234567');
    expect(normalizePhone('040-123 4567')).toBe('+358401234567');
    expect(normalizePhone('00447700900001')).toBe('+447700900001');
    expect(normalizePhone('+44 7700 900001')).toBe('+447700900001');
    expect(normalizePhone('12345')).toBeNull();
    expect(normalizePhone('not a number')).toBeNull();
    expect(normalizePhone('')).toBeNull();
  });

  it('accepts only six-digit codes', () => {
    expect(isValidOtp('123456')).toBe(true);
    expect(isValidOtp('12345')).toBe(false);
    expect(isValidOtp('12345a')).toBe(false);
  });

  it('checks free text', () => {
    expect(validateDocumentationBody('  ')).toBe('empty');
    expect(validateDocumentationBody('ok')).toBeNull();
    expect(validateDocumentationBody('x'.repeat(5001))).toBe('too_long');
    expect(validateIncidentMessage('')).toBeNull();
    expect(validateIncidentMessage('x'.repeat(501))).toBe('too_long');
  });

  it('reads task lists defensively', () => {
    expect(isTaskList([{ id: 't1', label: 'Lääkkeet' }])).toBe(true);
    expect(isTaskList([{ id: '', label: 'x' }])).toBe(false);
    expect(isTaskList('nope')).toBe(false);
    expect(parseTasks([{ id: 't1', label: 'A', extra: 1 }])).toEqual([{ id: 't1', label: 'A' }]);
    expect(parseTasks(null)).toEqual([]);
    expect(parseCompletedTasks(['t1', 2, null, 't2'])).toEqual(['t1', 't2']);
  });

  it('reads database error codes', () => {
    expect(errorCodeOf({ code: 'KO409', message: 'x' })).toBe('KO409');
    expect(errorCodeOf(new Error('x'))).toBeNull();
    expect(errorCodeOf(null)).toBeNull();
    expect(isVersionConflict({ code: 'KO409' })).toBe(true);
    expect(isVersionConflict({ code: 'KO403' })).toBe(false);
  });
});
