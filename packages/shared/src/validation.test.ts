import { validateVisitTimes } from './validation';

describe('validateVisitTimes', () => {
  it('accepts a duration that fits in the window', () => {
    expect(validateVisitTimes('08:00', '08:45', 30)).toBeNull();
    expect(validateVisitTimes('08:00', '08:30', 30)).toBeNull();
    expect(validateVisitTimes('00:00', '23:59', 480)).toBeNull();
  });

  it('rejects times that are not HH:mm', () => {
    expect(validateVisitTimes('8:00', '09:00', 30)).toBe('invalid_time');
    expect(validateVisitTimes('08:00', '24:00', 30)).toBe('invalid_time');
    expect(validateVisitTimes('', '09:00', 30)).toBe('invalid_time');
  });

  it('rejects a window that does not end after it starts', () => {
    expect(validateVisitTimes('09:00', '09:00', 30)).toBe('end_before_start');
    expect(validateVisitTimes('22:00', '01:00', 30)).toBe('end_before_start');
  });

  it('keeps the duration within 5-480 whole minutes', () => {
    expect(validateVisitTimes('08:00', '18:00', 4)).toBe('duration_range');
    expect(validateVisitTimes('08:00', '18:00', 481)).toBe('duration_range');
    expect(validateVisitTimes('08:00', '18:00', 30.5)).toBe('duration_range');
    expect(validateVisitTimes('08:00', '18:00', Number.NaN)).toBe('duration_range');
  });

  it('rejects a duration longer than the window', () => {
    expect(validateVisitTimes('08:00', '08:20', 30)).toBe('does_not_fit');
  });
});
