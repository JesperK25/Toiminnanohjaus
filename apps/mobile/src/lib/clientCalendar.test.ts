import { groupByDay, publishLabel, shortDateFi } from './clientCalendar';
import { taskProgress } from './daySummary';

describe('shortDateFi', () => {
  it('gives the weekday and the day', () => {
    expect(shortDateFi('2026-12-22')).toBe('ti 22.12.');
    expect(shortDateFi('2027-01-03')).toBe('su 3.1.');
  });
});

describe('publishLabel', () => {
  it('names the day before the visit', () => {
    expect(publishLabel('2026-12-22', '2026-12-16')).toBe('Lista julkaistaan 21.12.');
    expect(publishLabel('2027-01-01', '2026-12-16')).toBe('Lista julkaistaan 31.12.');
  });

  it('still says "tomorrow\'s list is published today" on the day before', () => {
    expect(publishLabel('2026-12-17', '2026-12-16')).toBe('Lista julkaistaan 16.12.');
  });

  it('does not promise a date that has already passed', () => {
    expect(publishLabel('2026-12-16', '2026-12-16')).toBe('Lista ei ole vielä julkaistu');
  });
});

describe('groupByDay', () => {
  it('groups by day in date order and names today and tomorrow', () => {
    const groups = groupByDay(
      [
        { id: 'c', visitDate: '2026-12-22' },
        { id: 'a', visitDate: '2026-12-16' },
        { id: 'b', visitDate: '2026-12-17' },
        { id: 'a2', visitDate: '2026-12-16' },
      ],
      '2026-12-16',
    );
    expect(groups.map((g) => g.title)).toEqual(['Tänään', 'Huomenna', 'ti 22.12.']);
    expect(groups[0]!.entries.map((e) => e.id)).toEqual(['a', 'a2']);
  });

  it('returns nothing for no entries', () => {
    expect(groupByDay([], '2026-12-16')).toEqual([]);
  });
});

describe('taskProgress', () => {
  const tasks = [{ id: 't1' }, { id: 't2' }, { id: 't3' }];

  it('counts ticked tasks', () => {
    expect(taskProgress(tasks, ['t1', 't3'])).toEqual({ done: 2, total: 3, allDone: false });
    expect(taskProgress(tasks, ['t3', 't2', 't1'])).toEqual({ done: 3, total: 3, allDone: true });
  });

  it('ignores ids that are not on the list, and a visit without tasks is never "all done"', () => {
    expect(taskProgress(tasks, ['t1', 'removed'])).toEqual({ done: 1, total: 3, allDone: false });
    expect(taskProgress([], ['t1'])).toEqual({ done: 0, total: 0, allDone: false });
  });
});
