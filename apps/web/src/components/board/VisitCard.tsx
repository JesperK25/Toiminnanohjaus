'use client';

import { useSortable } from '@dnd-kit/react/sortable';
import { helsinkiTimeRange } from '@kotiohjaus/shared';
import type { AssignmentWarning, BoardVisit, ColumnId } from '@kotiohjaus/shared';
import { fi } from '@/lib/fi';

const STATUS_CLASSES: Record<BoardVisit['status'], string> = {
  planned: '',
  in_progress: 'bg-sky-100 text-sky-900 border-sky-300',
  done: 'bg-emerald-100 text-emerald-900 border-emerald-300',
  cancelled: 'bg-slate-200 text-slate-700 border-slate-300',
  missed: 'bg-amber-100 text-amber-900 border-amber-300',
};

export function WarningBadges({ warnings }: { warnings: readonly AssignmentWarning[] }) {
  if (warnings.length === 0) return null;
  return (
    <ul className="mt-1.5 flex flex-wrap gap-1" aria-label="Varoitukset">
      {warnings.map((w) => (
        <li
          key={w}
          className="rounded border border-amber-400 bg-amber-50 px-1.5 py-0.5 text-xs font-medium text-amber-900"
        >
          <span aria-hidden="true">⚠ </span>
          {fi.warning[w]}
        </li>
      ))}
    </ul>
  );
}

interface VisitCardProps {
  visit: BoardVisit;
  index: number;
  column: ColumnId;
  warnings: readonly AssignmentWarning[];
  qualificationName: string | null;
  onOpen: (visitId: string) => void;
}

/**
 * One visit on the board. Only planned visits can be dragged; started, finished and
 * cancelled visits stay where they are. Status is always shown as text, not only as colour.
 */
export function VisitCard({
  visit,
  index,
  column,
  warnings,
  qualificationName,
  onOpen,
}: VisitCardProps) {
  const draggable = visit.status === 'planned';
  const { ref, isDragging } = useSortable({
    id: visit.id,
    index,
    group: column,
    type: 'visit',
    accept: 'visit',
    disabled: !draggable,
  });

  return (
    <li
      ref={ref}
      data-testid={`visit-${visit.id}`}
      className={[
        'rounded-md border bg-white p-2.5 text-sm shadow-sm outline-none',
        'focus-visible:ring-2 focus-visible:ring-indigo-600',
        draggable
          ? 'cursor-grab border-slate-300 active:cursor-grabbing'
          : 'border-slate-200 opacity-80',
        isDragging ? 'opacity-60 ring-2 ring-indigo-500' : '',
      ].join(' ')}
    >
      <div className="flex items-baseline justify-between gap-2">
        <span className="font-mono text-xs text-slate-700">
          {helsinkiTimeRange(visit.windowStart, visit.windowEnd)}
        </span>
        <span className="text-xs text-slate-600">{fi.board.minutes(visit.durationMin)}</span>
      </div>
      <p className="mt-0.5 font-medium text-slate-950">{visit.clientName}</p>

      <div className="mt-1 flex flex-wrap items-center gap-1">
        {visit.status !== 'planned' && (
          <span
            className={`rounded border px-1.5 py-0.5 text-xs font-medium ${STATUS_CLASSES[visit.status]}`}
          >
            {fi.status[visit.status]}
          </span>
        )}
        {qualificationName && (
          <span className="rounded border border-indigo-200 bg-indigo-50 px-1.5 py-0.5 text-xs text-indigo-900">
            {qualificationName}
          </span>
        )}
      </div>

      <WarningBadges warnings={warnings} />

      <button
        type="button"
        onClick={() => onOpen(visit.id)}
        // Keep the click from starting a drag.
        onPointerDown={(e) => e.stopPropagation()}
        onKeyDown={(e) => e.stopPropagation()}
        className="mt-2 rounded border border-slate-300 px-2 py-1 text-xs font-medium text-slate-800 hover:bg-slate-100 focus-visible:outline-2 focus-visible:outline-indigo-600"
      >
        {fi.board.openInstructions}
        <span className="sr-only">: {visit.clientName}</span>
      </button>
    </li>
  );
}
