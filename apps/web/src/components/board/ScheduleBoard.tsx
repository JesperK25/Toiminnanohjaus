'use client';

import { move } from '@dnd-kit/helpers';
import { DragDropProvider } from '@dnd-kit/react';
import { isSortable } from '@dnd-kit/react/sortable';
import { useState } from 'react';
import { UNASSIGNED, hasMissingInstructions, validateAssignment } from '@kotiohjaus/shared';
import type { AssignmentWarning, BoardVisit, ColumnId } from '@kotiohjaus/shared';
import type { BoardData } from '@/lib/data/board';
import { fi } from '@/lib/fi';
import { AddVisitPanel } from './AddVisitPanel';
import { BoardColumn, EmployeeHeader, UnassignedHeader } from './BoardColumn';
import { BoardToolbar } from './BoardToolbar';
import { VisitCard } from './VisitCard';
import { VisitInstructionsPanel } from './VisitInstructionsPanel';
import { useScheduleBoard } from './useScheduleBoard';

// Input: DragDropProvider registers the library's PointerSensor and KeyboardSensor by default,
// which is exactly what the board needs, so no custom sensors are configured:
//   mouse / pen  drag starts after 5 px of movement (or a 200 ms hold)
//   touch        drag starts after a 250 ms press, so a tablet can still scroll the board
//   keyboard     focus a card, Space to pick up, arrows to move, Space to drop, Escape to cancel

interface ScheduleBoardProps {
  initial: BoardData;
  /** Helsinki "today", from the server. */
  today: string;
}

export function ScheduleBoard({ initial, today }: ScheduleBoardProps) {
  const { data, board, publishedAt, setPublishedAt, connected, assign, applyRows, refetch } =
    useScheduleBoard(initial);

  // While a drag is in progress the cards follow `preview`. The real board changes only
  // on drop, through the pure moveVisit() in packages/shared.
  const [preview, setPreview] = useState<Record<ColumnId, string[]> | null>(null);
  const [openVisitId, setOpenVisitId] = useState<string | null>(null);
  const [adding, setAdding] = useState(false);
  const openVisitPanel = (id: string) => {
    setAdding(false);
    setOpenVisitId(id);
  };

  const columns = preview ?? board.columns;
  const visitsOf = (column: ColumnId): BoardVisit[] =>
    (columns[column] ?? [])
      .map((id) => board.visits[id])
      .filter((v): v is BoardVisit => v !== undefined);

  const unassigned = visitsOf(UNASSIGNED);
  const employeeIds = data.employees.map((e) => e.id);
  const hasVisits = Object.keys(board.visits).length > 0;
  const openVisit = openVisitId ? board.visits[openVisitId] : undefined;
  const employeeName = (id: string | null) => data.employees.find((e) => e.id === id)?.name ?? null;
  const qualificationName = (id: string | null) => (id ? (data.qualifications[id] ?? null) : null);

  return (
    <div className="flex min-h-0 flex-1 flex-col">
      <BoardToolbar
        data={data}
        board={board}
        today={today}
        publishedAt={publishedAt}
        connected={connected}
        unassignedCount={board.columns[UNASSIGNED]?.length ?? 0}
        onPublished={setPublishedAt}
        onRows={applyRows}
        onRefetch={refetch}
        onAddVisit={() => {
          setOpenVisitId(null);
          setAdding(true);
        }}
      />

      <p className="sr-only" id="board-drag-hint">
        {fi.board.dragHint}
      </p>

      {!hasVisits && (
        <p className="m-4 rounded-md border border-slate-200 bg-white p-4 text-sm text-slate-800">
          {fi.board.noVisits}
        </p>
      )}
      {hasVisits && employeeIds.length === 0 && (
        <p className="m-4 rounded-md border border-amber-300 bg-amber-50 p-4 text-sm text-amber-950">
          {fi.board.noEmployees}
        </p>
      )}

      <DragDropProvider
        onDragStart={() => setPreview(board.columns)}
        onDragOver={(event) => setPreview((current) => (current ? move(current, event) : current))}
        onDragEnd={(event) => {
          setPreview(null);
          if (event.canceled) return;
          const { source } = event.operation;
          if (!source || !isSortable(source)) return;
          // After the optimistic sort, `group` and `index` are where the card was dropped.
          assign(String(source.id), String(source.group ?? UNASSIGNED), source.index);
        }}
      >
        <div
          className="flex flex-1 items-start gap-3 overflow-x-auto p-4"
          aria-describedby="board-drag-hint"
        >
          <BoardColumn
            id={UNASSIGNED}
            title={fi.board.unassigned}
            header={<UnassignedHeader count={unassigned.length} />}
            count={unassigned.length}
            emptyText={fi.board.emptyColumn}
            tone="muted"
          >
            {unassigned.map((visit, index) => (
              <VisitCard
                key={visit.id}
                visit={visit}
                index={index}
                column={UNASSIGNED}
                warnings={hasMissingInstructions(visit) ? ['missing_instructions'] : []}
                qualificationName={qualificationName(visit.requiredQualificationId)}
                onOpen={openVisitPanel}
              />
            ))}
          </BoardColumn>

          {data.employees.map((employee) => {
            const visits = visitsOf(employee.id);
            return (
              <BoardColumn
                key={employee.id}
                id={employee.id}
                title={employee.name}
                header={
                  <EmployeeHeader
                    employee={employee}
                    visits={visits}
                    qualifications={data.qualifications}
                  />
                }
                count={visits.length}
                emptyText={fi.board.unassignedHint}
              >
                {visits.map((visit, index) => {
                  const warnings: AssignmentWarning[] = validateAssignment(
                    visit,
                    visits,
                    employee.shift,
                    employee.qualificationIds,
                  );
                  return (
                    <VisitCard
                      key={visit.id}
                      visit={visit}
                      index={index}
                      column={employee.id}
                      warnings={warnings}
                      qualificationName={qualificationName(visit.requiredQualificationId)}
                      onOpen={openVisitPanel}
                    />
                  );
                })}
              </BoardColumn>
            );
          })}
        </div>
      </DragDropProvider>

      {openVisit && (
        <VisitInstructionsPanel
          // A new version means someone changed the visit: start from the fresh values.
          key={`${openVisit.id}:${openVisit.version}`}
          visit={openVisit}
          today={today}
          assigneeName={employeeName(openVisit.assignedTo)}
          qualifications={data.qualifications}
          onClose={() => setOpenVisitId(null)}
          onRow={(row) => applyRows([row])}
          onRefetch={refetch}
        />
      )}

      {adding && (
        <AddVisitPanel
          data={data}
          onClose={() => setAdding(false)}
          onCreated={(row, clientName) => applyRows([row], { [row.client_id]: clientName })}
        />
      )}
    </div>
  );
}
