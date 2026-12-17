'use client';

import { useId, useState } from 'react';
import {
  VISIT_DURATION_MAX,
  VISIT_DURATION_MIN,
  helsinkiDate,
  helsinkiTime,
  isVersionConflict,
  validateVisitTimes,
} from '@kotiohjaus/shared';
import type { BoardVisit, VisitTask } from '@kotiohjaus/shared';
import { useToast } from '@/components/ui/Toaster';
import type { VisitRow } from '@/lib/data/board';
import { fi } from '@/lib/fi';
import { getSupabase } from '@/lib/supabase/client';
import { VisitTimeFields } from './VisitTimeFields';
import type { VisitTimeValues } from './VisitTimeFields';

interface PanelProps {
  visit: BoardVisit;
  /** Helsinki "today", from the server. */
  today: string;
  assigneeName: string | null;
  qualifications: Record<string, string>;
  onClose: () => void;
  onRow: (row: VisitRow) => void;
  onRefetch: () => Promise<void>;
}

const inputClass =
  'w-full rounded-md border border-slate-300 px-3 py-2 text-sm text-slate-900 ' +
  'focus-visible:outline-2 focus-visible:outline-indigo-600';

function timesOf(visit: BoardVisit): VisitTimeValues {
  return {
    start: helsinkiTime(visit.windowStart),
    end: helsinkiTime(visit.windowEnd),
    durationMin: String(visit.durationMin),
    qualificationId: visit.requiredQualificationId ?? '',
  };
}

/**
 * Side sheet for one visit: the time window, duration and required qualification, the
 * instructions and task list, and cancelling.
 */
export function VisitInstructionsPanel({
  visit,
  today,
  assigneeName,
  qualifications,
  onClose,
  onRow,
  onRefetch,
}: PanelProps) {
  const { toast } = useToast();
  const titleId = useId();
  const [instructions, setInstructions] = useState(visit.instructions ?? '');
  const [tasks, setTasks] = useState<VisitTask[]>(visit.tasks);
  const [newTask, setNewTask] = useState('');
  const [applyToFuture, setApplyToFuture] = useState(false);
  const [times, setTimes] = useState<VisitTimeValues>(() => timesOf(visit));
  const [timeError, setTimeError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  // Instructions can be edited until the visit is finished or cancelled.
  const editable = visit.status === 'planned' || visit.status === 'in_progress';
  // The time only while the visit is still ahead: planned, today or later.
  const timeEditable = visit.status === 'planned' && helsinkiDate(visit.windowStart) >= today;
  const original = timesOf(visit);
  const timesChanged =
    times.start !== original.start ||
    times.end !== original.end ||
    times.durationMin !== original.durationMin ||
    times.qualificationId !== original.qualificationId;
  const instructionsChanged =
    applyToFuture ||
    instructions !== (visit.instructions ?? '') ||
    JSON.stringify(tasks) !== JSON.stringify(visit.tasks);

  function addTask() {
    const label = newTask.trim();
    if (label === '') return;
    setTasks((current) => [...current, { id: crypto.randomUUID(), label }]);
    setNewTask('');
  }

  async function handleError(error: unknown) {
    toast(isVersionConflict(error) ? fi.board.conflict : fi.genericError, 'error');
    await onRefetch();
    onClose();
  }

  async function save() {
    const durationMin = Number(times.durationMin);
    if (timesChanged) {
      const problem = validateVisitTimes(times.start, times.end, durationMin);
      if (problem) {
        setTimeError(fi.visitForm.problem[problem]);
        return;
      }
    }
    setTimeError(null);
    setBusy(true);
    try {
      const supabase = getSupabase();
      let version = visit.version;
      if (timesChanged) {
        const { data, error } = await supabase.rpc('update_visit_details', {
          p_visit_id: visit.id,
          p_expected_version: version,
          p_window_start: times.start,
          p_window_end: times.end,
          p_duration_min: durationMin,
          p_required_qualification_id: times.qualificationId || undefined,
        });
        if (error || !data) {
          if (error?.code === 'KO422') {
            setTimeError(fi.visitForm.rejected);
            return;
          }
          await handleError(error);
          return;
        }
        onRow(data);
        version = data.version;
      }
      if (instructionsChanged) {
        const { data, error } = await supabase.rpc('update_visit_instructions', {
          p_visit_id: visit.id,
          p_instructions: instructions,
          p_tasks: tasks.map((t) => ({ id: t.id, label: t.label })),
          p_apply_to_future: applyToFuture,
          p_expected_version: version,
        });
        if (error || !data) {
          await handleError(error);
          return;
        }
        onRow(data);
      }
      toast(fi.panel.saved, 'success');
      onClose();
    } finally {
      setBusy(false);
    }
  }

  async function transition(to: 'cancelled' | 'missed') {
    let reason: string | null = null;
    if (to === 'cancelled') {
      reason = window.prompt(fi.panel.cancelReason, '');
      if (reason === null) return;
    } else if (!window.confirm(fi.panel.markMissed)) {
      return;
    }
    setBusy(true);
    try {
      const { data, error } = await getSupabase().rpc('transition_visit', {
        p_visit_id: visit.id,
        p_to_status: to,
        p_expected_version: visit.version,
        p_reason: reason ?? undefined,
      });
      if (error || !data) {
        await handleError(error);
        return;
      }
      onRow(data);
      toast(fi.panel.cancelled, 'success');
      onClose();
    } finally {
      setBusy(false);
    }
  }

  return (
    <aside
      role="dialog"
      aria-modal="false"
      aria-labelledby={titleId}
      className="fixed inset-y-0 right-0 z-40 flex w-full max-w-md flex-col border-l border-slate-300 bg-white shadow-2xl"
    >
      <header className="flex items-start justify-between gap-4 border-b border-slate-200 px-5 py-4">
        <div>
          <h2 id={titleId} className="text-lg font-semibold text-slate-950">
            {fi.panel.title}
          </h2>
          <p className="text-sm text-slate-800">{visit.clientName}</p>
        </div>
        <button
          type="button"
          onClick={onClose}
          className="rounded-md border border-slate-300 px-3 py-1.5 text-sm font-medium hover:bg-slate-100"
        >
          {fi.close}
        </button>
      </header>

      <div className="flex-1 space-y-5 overflow-y-auto px-5 py-4">
        <dl className="grid grid-cols-2 gap-x-4 gap-y-2 text-sm">
          <dt className="text-slate-600">{fi.panel.assignee}</dt>
          <dd>{assigneeName ?? fi.board.unassigned}</dd>
          <dt className="text-slate-600">Tila</dt>
          <dd>{fi.status[visit.status]}</dd>
        </dl>

        <fieldset disabled={!timeEditable || busy} className="space-y-2">
          <legend className="text-sm font-semibold text-slate-950">{fi.panel.timeTitle}</legend>
          <VisitTimeFields
            values={times}
            onChange={setTimes}
            qualifications={qualifications}
            durationMin={VISIT_DURATION_MIN}
            durationMax={VISIT_DURATION_MAX}
            disabled={!timeEditable || busy}
          />
          {!timeEditable && <p className="text-xs text-slate-600">{fi.panel.timeLocked}</p>}
          {timeError && (
            <p role="alert" className="rounded-md bg-red-50 p-3 text-sm text-red-900">
              {timeError}
            </p>
          )}
        </fieldset>

        {!editable && (
          <p className="rounded bg-slate-100 p-3 text-sm text-slate-800">{fi.panel.readOnly}</p>
        )}

        <label className="block text-sm font-medium text-slate-900">
          {fi.panel.instructions}
          <textarea
            value={instructions}
            onChange={(e) => setInstructions(e.target.value)}
            disabled={!editable || busy}
            rows={5}
            className={`${inputClass} mt-1 font-normal`}
          />
          <span className="mt-1 block text-xs font-normal text-slate-600">
            {fi.panel.instructionsHint}
          </span>
        </label>

        <fieldset disabled={!editable || busy}>
          <legend className="text-sm font-medium text-slate-900">{fi.panel.tasks}</legend>
          <ul className="mt-2 space-y-2">
            {tasks.map((task) => (
              <li key={task.id} className="flex items-center gap-2">
                <input
                  aria-label={task.label}
                  value={task.label}
                  onChange={(e) =>
                    setTasks((current) =>
                      current.map((t) => (t.id === task.id ? { ...t, label: e.target.value } : t)),
                    )
                  }
                  className={inputClass}
                />
                <button
                  type="button"
                  onClick={() => setTasks((current) => current.filter((t) => t.id !== task.id))}
                  aria-label={fi.panel.removeTask(task.label)}
                  className="rounded-md border border-slate-300 px-2.5 py-2 text-sm hover:bg-slate-100"
                >
                  ×
                </button>
              </li>
            ))}
          </ul>
          <div className="mt-2 flex gap-2">
            <input
              aria-label={fi.panel.taskPlaceholder}
              placeholder={fi.panel.taskPlaceholder}
              value={newTask}
              onChange={(e) => setNewTask(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Enter') {
                  e.preventDefault();
                  addTask();
                }
              }}
              className={inputClass}
            />
            <button
              type="button"
              onClick={addTask}
              className="shrink-0 rounded-md border border-slate-300 px-3 py-2 text-sm font-medium hover:bg-slate-100"
            >
              {fi.panel.addTask}
            </button>
          </div>
        </fieldset>

        {visit.planId && editable && (
          <label className="flex items-start gap-2 text-sm text-slate-900">
            <input
              type="checkbox"
              checked={applyToFuture}
              onChange={(e) => setApplyToFuture(e.target.checked)}
              disabled={busy}
              className="mt-0.5 size-4"
            />
            <span>
              {fi.panel.applyToFuture}
              <span className="block text-xs text-slate-600">{fi.panel.applyToFutureHint}</span>
            </span>
          </label>
        )}
      </div>

      <footer className="flex flex-wrap items-center gap-2 border-t border-slate-200 px-5 py-4">
        <button
          type="button"
          onClick={save}
          disabled={
            busy ||
            (!timesChanged && !instructionsChanged) ||
            (instructionsChanged && (!editable || tasks.some((t) => t.label.trim() === '')))
          }
          className="rounded-md bg-indigo-700 px-4 py-2 text-sm font-semibold text-white hover:bg-indigo-800 disabled:opacity-50"
        >
          {busy ? fi.saving : fi.save}
        </button>
        {visit.status === 'planned' && (
          <>
            <button
              type="button"
              onClick={() => transition('cancelled')}
              disabled={busy}
              className="rounded-md border border-red-300 px-3 py-2 text-sm font-medium text-red-800 hover:bg-red-50 disabled:opacity-50"
            >
              {fi.panel.cancelVisit}
            </button>
            <button
              type="button"
              onClick={() => transition('missed')}
              disabled={busy}
              className="rounded-md border border-slate-300 px-3 py-2 text-sm font-medium hover:bg-slate-100 disabled:opacity-50"
            >
              {fi.panel.markMissed}
            </button>
          </>
        )}
      </footer>
    </aside>
  );
}
