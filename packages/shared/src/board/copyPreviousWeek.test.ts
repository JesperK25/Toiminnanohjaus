import { copyPreviousWeek } from './copyPreviousWeek';
import { at, makeVisit } from './testUtils';

describe('copyPreviousWeek', () => {
  const previous = [
    { planId: 'p1', assignedTo: 'anna', sortOrder: 1 },
    { planId: 'p2', assignedTo: 'anna', sortOrder: 0 },
    { planId: 'p3', assignedTo: 'ben', sortOrder: 0 },
    { planId: 'p4', assignedTo: null, sortOrder: 0 },
  ];

  it('assigns to the same employee as a week ago, keeping their relative order', () => {
    const current = [
      makeVisit({ id: 'v1', planId: 'p1', version: 3 }),
      makeVisit({ id: 'v2', planId: 'p2', version: 1 }),
      makeVisit({ id: 'v3', planId: 'p3', version: 2 }),
    ];
    expect(copyPreviousWeek(current, previous, ['anna', 'ben'])).toEqual([
      { visitId: 'v2', assignee: 'anna', expectedVersion: 1 },
      { visitId: 'v1', assignee: 'anna', expectedVersion: 3 },
      { visitId: 'v3', assignee: 'ben', expectedVersion: 2 },
    ]);
  });

  it('skips employees who are not on shift today', () => {
    const current = [makeVisit({ id: 'v1', planId: 'p1' }), makeVisit({ id: 'v3', planId: 'p3' })];
    expect(copyPreviousWeek(current, previous, ['anna'])).toEqual([
      { visitId: 'v1', assignee: 'anna', expectedVersion: 1 },
    ]);
  });

  it('never touches visits that are already assigned or no longer planned', () => {
    const current = [
      makeVisit({ id: 'v1', planId: 'p1', assignedTo: 'ben' }),
      makeVisit({ id: 'v2', planId: 'p2', status: 'cancelled' }),
    ];
    expect(copyPreviousWeek(current, previous, ['anna', 'ben'])).toEqual([]);
  });

  it('leaves visits unassigned when there is nothing to copy from', () => {
    const current = [
      makeVisit({ id: 'extra', planId: null }),
      makeVisit({ id: 'new-plan', planId: 'p99' }),
      makeVisit({ id: 'was-unassigned', planId: 'p4' }),
    ];
    expect(copyPreviousWeek(current, previous, ['anna', 'ben'])).toEqual([]);
  });

  it('breaks ties in the previous order by time window', () => {
    const current = [
      makeVisit({ id: 'b', planId: 'pb', windowStart: at('09:00') }),
      makeVisit({ id: 'a', planId: 'pa', windowStart: at('07:00') }),
    ];
    const prev = [
      { planId: 'pa', assignedTo: 'anna', sortOrder: 0 },
      { planId: 'pb', assignedTo: 'anna', sortOrder: 0 },
    ];
    expect(copyPreviousWeek(current, prev, ['anna']).map((i) => i.visitId)).toEqual(['a', 'b']);
  });
});
