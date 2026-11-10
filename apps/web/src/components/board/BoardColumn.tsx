'use client';

import { CollisionPriority } from '@dnd-kit/abstract';
import { useDroppable } from '@dnd-kit/react';
import { calculateWorkload, helsinkiTimeRange } from '@kotiohjaus/shared';
import type { BoardVisit, ColumnId, Workload } from '@kotiohjaus/shared';
import type { ReactNode } from 'react';
import type { BoardEmployee } from '@/lib/data/board';
import { fi } from '@/lib/fi';

const LEVEL_BAR: Record<Workload['level'], string> = {
  ok: 'bg-emerald-600',
  high: 'bg-amber-500',
  over: 'bg-red-600',
};

const LEVEL_TEXT: Record<Workload['level'], string> = {
  ok: 'text-emerald-800',
  high: 'text-amber-800',
  over: 'text-red-800',
};

/** Total visit minutes against the shift length. The level is shown as text and colour. */
export function WorkloadMeter({ workload }: { workload: Workload }) {
  const percent = Number.isFinite(workload.ratio)
    ? Math.min(100, Math.round(workload.ratio * 100))
    : 100;
  return (
    <div className="mt-2">
      <div className="flex items-baseline justify-between text-xs">
        <span className="text-slate-700">
          {fi.board.workloadLabel}: {fi.board.workload(workload.totalMin, workload.shiftMin)}
        </span>
        <span className={`font-semibold ${LEVEL_TEXT[workload.level]}`}>
          {fi.workloadLevel[workload.level]}
        </span>
      </div>
      <div
        className="mt-1 h-1.5 w-full overflow-hidden rounded bg-slate-200"
        role="progressbar"
        aria-label={fi.board.workloadLabel}
        aria-valuemin={0}
        aria-valuemax={100}
        aria-valuenow={percent}
      >
        <div className={`h-full ${LEVEL_BAR[workload.level]}`} style={{ width: `${percent}%` }} />
      </div>
    </div>
  );
}

interface BoardColumnProps {
  id: ColumnId;
  title: string;
  header: ReactNode;
  count: number;
  children: ReactNode;
  emptyText: string;
  tone?: 'default' | 'muted';
}

/**
 * A column is a drop target of its own (low collision priority), so an EMPTY column
 * still accepts a card. The cards inside are sortable items of the same group.
 */
export function BoardColumn({
  id,
  title,
  header,
  count,
  children,
  emptyText,
  tone = 'default',
}: BoardColumnProps) {
  const { ref, isDropTarget } = useDroppable({
    id,
    type: 'column',
    accept: 'visit',
    collisionPriority: CollisionPriority.Low,
  });

  return (
    <section
      ref={ref}
      aria-label={`${title}, ${fi.board.visitCount(count)}`}
      data-testid={`column-${id}`}
      className={[
        'flex w-72 shrink-0 flex-col rounded-lg border p-3',
        tone === 'muted' ? 'border-slate-300 bg-slate-100' : 'border-slate-200 bg-slate-50',
        isDropTarget ? 'ring-2 ring-indigo-500' : '',
      ].join(' ')}
    >
      <header className="mb-2">{header}</header>
      <ul className="flex min-h-24 flex-1 flex-col gap-2">
        {children}
        {count === 0 && (
          <li className="rounded border border-dashed border-slate-300 p-3 text-center text-xs text-slate-600">
            {emptyText}
          </li>
        )}
      </ul>
    </section>
  );
}

export function UnassignedHeader({ count }: { count: number }) {
  return (
    <>
      <h2 className="text-base font-semibold text-slate-950">{fi.board.unassigned}</h2>
      <p className="text-xs text-slate-700">{fi.board.visitCount(count)}</p>
    </>
  );
}

interface EmployeeHeaderProps {
  employee: BoardEmployee;
  visits: readonly BoardVisit[];
  qualifications: Record<string, string>;
}

export function EmployeeHeader({ employee, visits, qualifications }: EmployeeHeaderProps) {
  const workload = calculateWorkload(visits, employee.shift);
  const qualificationNames = employee.qualificationIds
    .map((id) => qualifications[id])
    .filter((name): name is string => Boolean(name));

  return (
    <>
      <h2 className="text-base font-semibold text-slate-950">{employee.name}</h2>
      <p className="text-xs text-slate-700">
        {employee.title ? `${employee.title} · ` : ''}
        {employee.shift ? (
          fi.board.shift(helsinkiTimeRange(employee.shift.startsAt, employee.shift.endsAt))
        ) : (
          <span className="font-semibold text-red-800">{fi.board.notOnShift}</span>
        )}
      </p>
      {qualificationNames.length > 0 && (
        <p className="mt-1 text-xs text-slate-600">{qualificationNames.join(' · ')}</p>
      )}
      <WorkloadMeter workload={workload} />
    </>
  );
}
