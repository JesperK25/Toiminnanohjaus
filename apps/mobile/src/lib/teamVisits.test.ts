import { doneCount, groupByAssignee } from './teamVisits';
import type { TeamVisit } from './teamVisits';

function visit(overrides: Partial<TeamVisit> & { visitId: string }): TeamVisit {
  return {
    assigneeId: 'juho',
    assigneeName: 'Juho Mäkinen',
    clientName: 'Veikko Rantanen',
    windowStart: '2026-11-10T06:00:00.000Z',
    windowEnd: '2026-11-10T06:45:00.000Z',
    durationMin: 30,
    status: 'planned',
    sortOrder: 0,
    ...overrides,
  };
}

describe('groupByAssignee', () => {
  it('returns nothing for an empty list', () => {
    expect(groupByAssignee([])).toEqual([]);
  });

  it('makes one section per colleague, in alphabetical order', () => {
    const sections = groupByAssignee([
      visit({ visitId: 'v1', assigneeId: 'sanna', assigneeName: 'Sanna Nieminen' }),
      visit({ visitId: 'v2', assigneeId: 'juho', assigneeName: 'Juho Mäkinen' }),
      visit({ visitId: 'v3', assigneeId: 'sanna', assigneeName: 'Sanna Nieminen', sortOrder: 1 }),
      // Finnish collation: Ä comes after Z.
      visit({ visitId: 'v4', assigneeId: 'aino', assigneeName: 'Äijälä Aino' }),
    ]);

    expect(sections.map((s) => s.assigneeName)).toEqual([
      'Juho Mäkinen',
      'Sanna Nieminen',
      'Äijälä Aino',
    ]);
    expect(sections[1]?.visits.map((v) => v.visitId)).toEqual(['v1', 'v3']);
  });

  it("keeps each colleague's visits in the supervisor's order", () => {
    const [section] = groupByAssignee([
      visit({ visitId: 'third', sortOrder: 2 }),
      visit({ visitId: 'first', sortOrder: 0 }),
      visit({ visitId: 'second', sortOrder: 1 }),
    ]);
    expect(section?.visits.map((v) => v.visitId)).toEqual(['first', 'second', 'third']);
  });

  it('falls back to the time window when the order is equal', () => {
    const [section] = groupByAssignee([
      visit({ visitId: 'late', windowStart: '2026-11-10T09:00:00.000Z' }),
      visit({ visitId: 'early', windowStart: '2026-11-10T05:00:00.000Z' }),
    ]);
    expect(section?.visits.map((v) => v.visitId)).toEqual(['early', 'late']);
  });

  it('does not mutate its input', () => {
    const input = [visit({ visitId: 'b', sortOrder: 1 }), visit({ visitId: 'a', sortOrder: 0 })];
    groupByAssignee(input);
    expect(input.map((v) => v.visitId)).toEqual(['b', 'a']);
  });

  it('counts finished visits', () => {
    const [section] = groupByAssignee([
      visit({ visitId: 'v1', status: 'done' }),
      visit({ visitId: 'v2', status: 'in_progress', sortOrder: 1 }),
      visit({ visitId: 'v3', status: 'done', sortOrder: 2 }),
    ]);
    expect(doneCount(section!)).toBe(2);
  });
});
