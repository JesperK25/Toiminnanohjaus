import { formatDurationFi, initials, summarizeDay } from './daySummary';
import type { SummaryVisit } from './daySummary';

function visit(overrides: Partial<SummaryVisit> & { id: string }): SummaryVisit {
  return {
    status: 'planned',
    durationMin: 30,
    windowStart: '2026-12-16T06:00:00.000Z',
    startedAt: null,
    endedAt: null,
    ...overrides,
  };
}

function doneVisit(id: string, start: string, end: string, durationMin = 30): SummaryVisit {
  return visit({ id, status: 'done', durationMin, startedAt: start, endedAt: end });
}

describe('summarizeDay', () => {
  it('handles an empty day', () => {
    expect(summarizeDay([])).toEqual({
      total: 0,
      done: 0,
      plannedMin: 0,
      reportedMin: 0,
      current: null,
      next: null,
      state: 'empty',
    });
  });

  it('counts done visits and compares reported with planned time', () => {
    const summary = summarizeDay([
      doneVisit('a', '2026-12-16T06:05:00.000Z', '2026-12-16T06:37:00.000Z', 30),
      doneVisit('b', '2026-12-16T07:00:00.000Z', '2026-12-16T07:44:00.000Z', 45),
      visit({ id: 'c', durationMin: 20 }),
    ]);
    expect(summary).toMatchObject({ total: 3, done: 2, plannedMin: 95, reportedMin: 76 });
    expect(summary.state).toBe('upcoming');
    expect(summary.next?.id).toBe('c');
  });

  it('leaves cancelled visits out of every number', () => {
    const summary = summarizeDay([
      doneVisit('a', '2026-12-16T06:00:00.000Z', '2026-12-16T06:30:00.000Z'),
      visit({ id: 'x', status: 'cancelled', durationMin: 60 }),
    ]);
    expect(summary).toMatchObject({ total: 1, done: 1, plannedMin: 30, state: 'allDone' });
  });

  it('reports a visit in progress before the next one', () => {
    const summary = summarizeDay([
      visit({ id: 'now', status: 'in_progress', startedAt: '2026-12-16T06:05:00.000Z' }),
      visit({ id: 'later' }),
    ]);
    expect(summary.state).toBe('inProgress');
    expect(summary.current?.id).toBe('now');
    expect(summary.next?.id).toBe('later');
  });

  it('takes the next visit in the supervisor order, not by time', () => {
    const summary = summarizeDay([
      visit({ id: 'first-in-order', windowStart: '2026-12-16T09:00:00.000Z' }),
      visit({ id: 'earlier-window', windowStart: '2026-12-16T06:00:00.000Z' }),
    ]);
    expect(summary.next?.id).toBe('first-in-order');
  });

  it('tells "all done" from "finished with missed visits"', () => {
    const missed = summarizeDay([
      doneVisit('a', '2026-12-16T06:00:00.000Z', '2026-12-16T06:30:00.000Z'),
      visit({ id: 'b', status: 'missed' }),
    ]);
    expect(missed.state).toBe('finished');
    expect(missed.done).toBe(1);
  });

  it('never counts negative or missing reported times', () => {
    const summary = summarizeDay([
      visit({ id: 'a', status: 'done', startedAt: '2026-12-16T06:00:00.000Z', endedAt: null }),
      doneVisit('b', '2026-12-16T07:00:00.000Z', '2026-12-16T06:59:00.000Z'),
    ]);
    expect(summary.reportedMin).toBe(0);
  });
});

describe('formatDurationFi', () => {
  it('formats minutes as hours and minutes', () => {
    expect(formatDurationFi(0)).toBe('0 min');
    expect(formatDurationFi(45)).toBe('45 min');
    expect(formatDurationFi(60)).toBe('1 h');
    expect(formatDurationFi(418)).toBe('6 h 58 min');
    expect(formatDurationFi(-5)).toBe('0 min');
  });
});

describe('initials', () => {
  it('takes the first and last initial', () => {
    expect(initials('Helmi Saarinen')).toBe('HS');
    expect(initials('  aune   maria lehtonen ')).toBe('AL');
    expect(initials('Äijälä')).toBe('Ä');
    expect(initials('')).toBe('?');
  });
});
