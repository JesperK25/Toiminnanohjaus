import { UNASSIGNED, columnOf, compareByWindow } from './types';
import type { Board, BoardVisit, ColumnId } from './types';

export type MoveError = 'unknown_visit' | 'unknown_column';

export type MoveResult =
  { ok: true; board: Board; changed: boolean } | { ok: false; error: MoveError };

function sameOrder(a: readonly string[], b: readonly string[]): boolean {
  return a.length === b.length && a.every((id, i) => id === b[i]);
}

/**
 * Moves a visit to `toColumn` at `toIndex` and returns a NEW board.
 *
 * - `toIndex` is the position among the OTHER visits of the target column
 *   (the same meaning as `p_target_index` in the `assign_visit` RPC). It is clamped.
 * - The unassigned column is always ordered by time window, so its index is ignored.
 * - `sortOrder` is renumbered 0..n-1 in the source and the target column.
 * - Moving a visit to where it already is returns the same board with `changed: false`.
 * - An unknown visit or column returns an error and never throws.
 */
export function moveVisit(
  board: Board,
  visitId: string,
  toColumn: ColumnId,
  toIndex: number,
): MoveResult {
  const visit = board.visits[visitId];
  if (!visit) return { ok: false, error: 'unknown_visit' };

  const targetBefore = board.columns[toColumn];
  if (!targetBefore) return { ok: false, error: 'unknown_column' };

  const fromColumn = columnOf(visit);
  const sourceBefore = board.columns[fromColumn] ?? [];
  const sameColumn = fromColumn === toColumn;

  const sourceAfter = sourceBefore.filter((id) => id !== visitId);
  const targetOthers = sameColumn ? sourceAfter : targetBefore.filter((id) => id !== visitId);

  let targetAfter: string[];
  if (toColumn === UNASSIGNED) {
    targetAfter = [...targetOthers, visitId].sort((a, b) =>
      compareByWindow(board.visits[a] as BoardVisit, board.visits[b] as BoardVisit),
    );
  } else {
    const index = Number.isFinite(toIndex)
      ? Math.min(Math.max(Math.trunc(toIndex), 0), targetOthers.length)
      : targetOthers.length;
    targetAfter = [...targetOthers.slice(0, index), visitId, ...targetOthers.slice(index)];
  }

  if (sameColumn && sameOrder(targetAfter, targetBefore)) {
    return { ok: true, board, changed: false };
  }

  const columns: Record<ColumnId, string[]> = { ...board.columns, [toColumn]: targetAfter };
  if (!sameColumn) columns[fromColumn] = sourceAfter;

  const visits: Record<string, BoardVisit> = { ...board.visits };
  const renumber = (ids: readonly string[], assignedTo: string | null) => {
    ids.forEach((id, sortOrder) => {
      const current = visits[id];
      if (!current) return;
      if (current.sortOrder !== sortOrder || current.assignedTo !== assignedTo) {
        visits[id] = { ...current, sortOrder, assignedTo };
      }
    });
  };

  renumber(targetAfter, toColumn === UNASSIGNED ? null : toColumn);
  if (!sameColumn) renumber(sourceAfter, fromColumn === UNASSIGNED ? null : fromColumn);

  return { ok: true, board: { columns, visits }, changed: true };
}
