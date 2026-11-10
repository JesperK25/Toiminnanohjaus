import { calculateWorkload } from './calculateWorkload';
import { at, makeShift, makeVisit } from './testUtils';
import { hasMissingInstructions, validateAssignment } from './validateAssignment';

const shift = makeShift('anna', at('05:00'), at('13:00')); // 8 hours

describe('validateAssignment', () => {
  it('returns no warnings for a visit that fits', () => {
    const visit = makeVisit({ id: 'v1', windowStart: at('06:00'), windowEnd: at('06:45') });
    expect(validateAssignment(visit, [visit], shift, [])).toEqual([]);
  });

  it('warns when the time window intersects another visit in the column', () => {
    const visit = makeVisit({ id: 'v1', windowStart: at('06:00'), windowEnd: at('06:45') });
    const other = makeVisit({ id: 'v2', windowStart: at('06:30'), windowEnd: at('07:00') });
    expect(validateAssignment(visit, [visit, other], shift, [])).toContain('overlap');
  });

  it('does not treat back-to-back windows as an overlap', () => {
    const visit = makeVisit({ id: 'v1', windowStart: at('06:00'), windowEnd: at('06:45') });
    const other = makeVisit({ id: 'v2', windowStart: at('06:45'), windowEnd: at('07:15') });
    expect(validateAssignment(visit, [other], shift, [])).not.toContain('overlap');
  });

  it('ignores cancelled and missed visits when looking for overlaps', () => {
    const visit = makeVisit({ id: 'v1' });
    const cancelled = makeVisit({ id: 'v2', status: 'cancelled' });
    const missed = makeVisit({ id: 'v3', status: 'missed' });
    expect(validateAssignment(visit, [cancelled, missed], shift, [])).not.toContain('overlap');
  });

  it('warns when the employee lacks the required qualification', () => {
    const visit = makeVisit({ id: 'v1', requiredQualificationId: 'insulin' });
    expect(validateAssignment(visit, [], shift, ['medication'])).toContain('missing_qualification');
    expect(validateAssignment(visit, [], shift, ['insulin'])).not.toContain(
      'missing_qualification',
    );
  });

  it('warns when the total duration is longer than the shift', () => {
    const short = makeShift('anna', at('06:00'), at('07:00')); // 60 min
    const visit = makeVisit({ id: 'v1', durationMin: 40 });
    const other = makeVisit({
      id: 'v2',
      durationMin: 30,
      windowStart: at('06:45'),
      windowEnd: at('07:00'),
    });
    expect(validateAssignment(visit, [other], short, [])).toContain('exceeds_shift');
    expect(validateAssignment(visit, [], short, [])).not.toContain('exceeds_shift');
  });

  it('warns when the window is outside the shift, or there is no shift at all', () => {
    const evening = makeVisit({ id: 'v1', windowStart: at('15:00'), windowEnd: at('15:45') });
    expect(validateAssignment(evening, [], shift, [])).toContain('outside_shift');
    expect(validateAssignment(evening, [], null, [])).toEqual(['not_on_shift']);
  });

  it('warns when there are neither instructions nor tasks', () => {
    const empty = makeVisit({ id: 'v1', instructions: '  ', tasks: [] });
    const withTasks = makeVisit({ id: 'v2', instructions: null, tasks: [{ id: 't', label: 'x' }] });
    expect(validateAssignment(empty, [], shift, [])).toContain('missing_instructions');
    expect(hasMissingInstructions(withTasks)).toBe(false);
  });

  it('never throws and can report several warnings at once', () => {
    const visit = makeVisit({
      id: 'v1',
      requiredQualificationId: 'wound',
      instructions: null,
      windowStart: at('15:00'),
      windowEnd: at('15:30'),
    });
    expect(validateAssignment(visit, [], shift, [])).toEqual([
      'missing_qualification',
      'outside_shift',
      'missing_instructions',
    ]);
  });
});

describe('calculateWorkload', () => {
  it('sums active visits against the shift length', () => {
    const visits = [
      makeVisit({ id: 'v1', durationMin: 120 }),
      makeVisit({ id: 'v2', durationMin: 120 }),
      makeVisit({ id: 'v3', durationMin: 60, status: 'cancelled' }),
    ];
    expect(calculateWorkload(visits, shift)).toEqual({
      totalMin: 240,
      shiftMin: 480,
      ratio: 0.5,
      level: 'ok',
    });
  });

  it('reports high from 85 % and over above 100 %', () => {
    const one = (durationMin: number) => [makeVisit({ id: 'v', durationMin })];
    expect(calculateWorkload(one(407), shift).level).toBe('ok');
    expect(calculateWorkload(one(408), shift).level).toBe('high');
    expect(calculateWorkload(one(480), shift).level).toBe('high');
    expect(calculateWorkload(one(481), shift).level).toBe('over');
  });

  it('handles a missing shift', () => {
    expect(calculateWorkload([], null)).toEqual({
      totalMin: 0,
      shiftMin: 0,
      ratio: 0,
      level: 'ok',
    });
    const busy = calculateWorkload([makeVisit({ id: 'v', durationMin: 30 })], null);
    expect(busy.level).toBe('over');
    expect(busy.ratio).toBe(Number.POSITIVE_INFINITY);
  });
});
