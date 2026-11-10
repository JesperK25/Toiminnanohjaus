import { UNASSIGNED, columnOf, compareByWindow } from './types';
import type { Board, BoardVisit, ColumnId } from './types';

/**
 * Builds the board state from visit rows.
 *
 * Columns are created for the unassigned column, for every id in `employeeIds`
 * (employees on shift, in display order) and for anyone else who already has a
 * visit assigned, so no visit is ever hidden.
 */
export function buildBoard(visits: readonly BoardVisit[], employeeIds: readonly string[]): Board {
  const columns: Record<ColumnId, string[]> = { [UNASSIGNED]: [] };
  for (const id of employeeIds) columns[id] = [];

  const byId: Record<string, BoardVisit> = {};
  const grouped = new Map<ColumnId, BoardVisit[]>();
  for (const visit of visits) {
    byId[visit.id] = visit;
    const column = columnOf(visit);
    const list = grouped.get(column);
    if (list) list.push(visit);
    else grouped.set(column, [visit]);
  }

  for (const [column, list] of grouped) {
    const sorted =
      column === UNASSIGNED
        ? list.slice().sort(compareByWindow)
        : list.slice().sort((a, b) => a.sortOrder - b.sortOrder || compareByWindow(a, b));
    columns[column] = sorted.map((v) => v.id);
  }

  return { columns, visits: byId };
}

/** The visits of one column, in order. */
export function columnVisits(board: Board, column: ColumnId): BoardVisit[] {
  return (board.columns[column] ?? [])
    .map((id) => board.visits[id])
    .filter((v): v is BoardVisit => v !== undefined);
}

/**
 * Applies fresh server rows to the board (after an RPC or a Realtime event).
 * Rows replace their visit and are re-filed into the right column by `assignedTo` and
 * `sortOrder`. A row whose version is OLDER than the one on the board is ignored.
 */
export function applyServerVisits(board: Board, rows: readonly BoardVisit[]): Board {
  if (rows.length === 0) return board;

  const visits: Record<string, BoardVisit> = { ...board.visits };
  let touched = false;
  for (const row of rows) {
    const existing = visits[row.id];
    if (existing && existing.version > row.version) continue;
    visits[row.id] = row;
    touched = true;
  }
  if (!touched) return board;

  const employeeIds = Object.keys(board.columns).filter((c) => c !== UNASSIGNED);
  return buildBoard(Object.values(visits), employeeIds);
}

/** Removes visits from the board (for example after a Realtime DELETE). */
export function removeVisits(board: Board, visitIds: readonly string[]): Board {
  const remove = new Set(visitIds.filter((id) => board.visits[id]));
  if (remove.size === 0) return board;
  const remaining = Object.values(board.visits).filter((v) => !remove.has(v.id));
  const employeeIds = Object.keys(board.columns).filter((c) => c !== UNASSIGNED);
  return buildBoard(remaining, employeeIds);
}
