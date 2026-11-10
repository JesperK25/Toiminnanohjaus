import { applyServerVisits, buildBoard, columnVisits, removeVisits } from './buildBoard';
import { moveVisit } from './moveVisit';
import { reorder } from './reorder';
import { at, makeBoard, makeVisit } from './testUtils';
import { UNASSIGNED } from './types';

describe('reorder', () => {
  it('moves an item forward and backward without mutating the input', () => {
    const list = ['a', 'b', 'c', 'd'];
    expect(reorder(list, 0, 2)).toEqual(['b', 'c', 'a', 'd']);
    expect(reorder(list, 3, 0)).toEqual(['d', 'a', 'b', 'c']);
    expect(list).toEqual(['a', 'b', 'c', 'd']);
  });

  it('returns the same array when nothing moves', () => {
    const list = ['a', 'b'];
    expect(reorder(list, 1, 1)).toBe(list);
    expect(reorder([], 0, 3)).toEqual([]);
  });

  it('clamps indices that are out of range', () => {
    expect(reorder(['a', 'b', 'c'], -5, 99)).toEqual(['b', 'c', 'a']);
  });
});

describe('buildBoard', () => {
  it('orders employee columns by sortOrder and the unassigned column by time window', () => {
    const board = makeBoard([
      makeVisit({ id: 'late', windowStart: at('09:00'), windowEnd: at('09:30') }),
      makeVisit({ id: 'early', windowStart: at('05:00'), windowEnd: at('05:30') }),
      makeVisit({ id: 'second', assignedTo: 'anna', sortOrder: 1 }),
      makeVisit({ id: 'first', assignedTo: 'anna', sortOrder: 0 }),
    ]);
    expect(board.columns[UNASSIGNED]).toEqual(['early', 'late']);
    expect(board.columns.anna).toEqual(['first', 'second']);
    expect(board.columns.ben).toEqual([]);
  });

  it('creates a column for an assignee who is not on shift, so no visit is hidden', () => {
    const board = buildBoard([makeVisit({ id: 'v1', assignedTo: 'carl' })], ['anna']);
    expect(board.columns.carl).toEqual(['v1']);
  });
});

describe('moveVisit', () => {
  const visits = () => [
    makeVisit({ id: 'u1', windowStart: at('06:00'), windowEnd: at('06:30') }),
    makeVisit({ id: 'u2', windowStart: at('08:00'), windowEnd: at('08:30') }),
    makeVisit({ id: 'a1', assignedTo: 'anna', sortOrder: 0 }),
    makeVisit({ id: 'a2', assignedTo: 'anna', sortOrder: 1 }),
    makeVisit({ id: 'a3', assignedTo: 'anna', sortOrder: 2 }),
  ];

  it('assigns an unassigned visit to an employee at the given index', () => {
    const board = makeBoard(visits());
    const result = moveVisit(board, 'u1', 'anna', 1);
    if (!result.ok) throw new Error('expected ok');

    expect(result.changed).toBe(true);
    expect(result.board.columns.anna).toEqual(['a1', 'u1', 'a2', 'a3']);
    expect(result.board.columns[UNASSIGNED]).toEqual(['u2']);
    expect(result.board.visits.u1?.assignedTo).toBe('anna');
    expect(columnVisits(result.board, 'anna').map((v) => v.sortOrder)).toEqual([0, 1, 2, 3]);
    expect(result.board.visits.u2?.sortOrder).toBe(0);
  });

  it('does not mutate the input board', () => {
    const board = makeBoard(visits());
    const snapshot = JSON.stringify(board);
    moveVisit(board, 'u1', 'anna', 0);
    expect(JSON.stringify(board)).toBe(snapshot);
  });

  it('reorders inside one column', () => {
    const board = makeBoard(visits());
    const result = moveVisit(board, 'a3', 'anna', 0);
    if (!result.ok) throw new Error('expected ok');
    expect(result.board.columns.anna).toEqual(['a3', 'a1', 'a2']);
    expect(columnVisits(result.board, 'anna').map((v) => v.sortOrder)).toEqual([0, 1, 2]);
  });

  it('moves between two employees and renumbers both columns', () => {
    const board = makeBoard(visits());
    const result = moveVisit(board, 'a1', 'ben', 0);
    if (!result.ok) throw new Error('expected ok');
    expect(result.board.columns.anna).toEqual(['a2', 'a3']);
    expect(result.board.columns.ben).toEqual(['a1']);
    expect(columnVisits(result.board, 'anna').map((v) => v.sortOrder)).toEqual([0, 1]);
    expect(result.board.visits.a1).toMatchObject({ assignedTo: 'ben', sortOrder: 0 });
  });

  it('ignores the index in the unassigned column and sorts by time window', () => {
    const board = makeBoard([
      ...visits(),
      makeVisit({
        id: 'a4',
        assignedTo: 'anna',
        sortOrder: 3,
        windowStart: at('07:00'),
        windowEnd: at('07:30'),
      }),
    ]);
    const result = moveVisit(board, 'a4', UNASSIGNED, 0);
    if (!result.ok) throw new Error('expected ok');
    expect(result.board.columns[UNASSIGNED]).toEqual(['u1', 'a4', 'u2']);
    expect(result.board.visits.a4?.assignedTo).toBeNull();
  });

  it('is a no-op when the visit is dropped where it already is', () => {
    const board = makeBoard(visits());
    const result = moveVisit(board, 'a2', 'anna', 1);
    expect(result).toEqual({ ok: true, board, changed: false });
    if (result.ok) expect(result.board).toBe(board);
  });

  it('clamps an index that is too large or negative', () => {
    const board = makeBoard(visits());
    const end = moveVisit(board, 'u1', 'anna', 99);
    const start = moveVisit(board, 'u1', 'anna', -3);
    if (!end.ok || !start.ok) throw new Error('expected ok');
    expect(end.board.columns.anna).toEqual(['a1', 'a2', 'a3', 'u1']);
    expect(start.board.columns.anna).toEqual(['u1', 'a1', 'a2', 'a3']);
  });

  it('returns an error for an unknown visit or column', () => {
    const board = makeBoard(visits());
    expect(moveVisit(board, 'nope', 'anna', 0)).toEqual({ ok: false, error: 'unknown_visit' });
    expect(moveVisit(board, 'u1', 'nobody', 0)).toEqual({ ok: false, error: 'unknown_column' });
  });
});

describe('applyServerVisits / removeVisits', () => {
  it('re-files a visit when the server says it moved', () => {
    const board = makeBoard([makeVisit({ id: 'v1', assignedTo: 'anna', version: 1 })]);
    const next = applyServerVisits(board, [
      makeVisit({ id: 'v1', assignedTo: 'ben', version: 2, sortOrder: 0 }),
    ]);
    expect(next.columns.anna).toEqual([]);
    expect(next.columns.ben).toEqual(['v1']);
    expect(next.visits.v1?.version).toBe(2);
  });

  it('ignores a row that is older than what the board already has', () => {
    const board = makeBoard([makeVisit({ id: 'v1', assignedTo: 'anna', version: 5 })]);
    const next = applyServerVisits(board, [makeVisit({ id: 'v1', assignedTo: 'ben', version: 4 })]);
    expect(next).toBe(board);
  });

  it('adds a visit that was not on the board yet', () => {
    const board = makeBoard([]);
    const next = applyServerVisits(board, [makeVisit({ id: 'new' })]);
    expect(next.columns[UNASSIGNED]).toEqual(['new']);
  });

  it('removes visits and keeps the empty columns', () => {
    const board = makeBoard([makeVisit({ id: 'v1', assignedTo: 'anna' })]);
    const next = removeVisits(board, ['v1', 'unknown']);
    expect(next.columns.anna).toEqual([]);
    expect(next.visits.v1).toBeUndefined();
    expect(removeVisits(board, ['unknown'])).toBe(board);
  });
});
