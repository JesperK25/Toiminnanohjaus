'use client';

import { useEffect, useId, useState } from 'react';
import type { FormEvent } from 'react';
import {
  VISIT_DURATION_MAX,
  VISIT_DURATION_MIN,
  formatDateFi,
  validateVisitTimes,
} from '@kotiohjaus/shared';
import { useToast } from '@/components/ui/Toaster';
import type { BoardData, VisitRow } from '@/lib/data/board';
import { fi } from '@/lib/fi';
import { getSupabase } from '@/lib/supabase/client';
import { VisitTimeFields } from './VisitTimeFields';
import type { VisitTimeValues } from './VisitTimeFields';

interface AddVisitPanelProps {
  data: BoardData;
  onClose: () => void;
  /** The new row, with the client's name for the card. */
  onCreated: (row: VisitRow, clientName: string) => void;
}

const inputClass =
  'mt-1 w-full rounded-md border border-slate-300 bg-white px-3 py-2 text-sm font-normal text-slate-900 ' +
  'focus-visible:outline-2 focus-visible:outline-indigo-600';

const UNASSIGNED = '';

/** Side sheet for adding a one-off visit to the team's board on the board's day. */
export function AddVisitPanel({ data, onClose, onCreated }: AddVisitPanelProps) {
  const { toast } = useToast();
  const titleId = useId();
  const [clients, setClients] = useState<{ id: string; full_name: string }[] | null>(null);
  const [clientId, setClientId] = useState('');
  const [times, setTimes] = useState<VisitTimeValues>({
    start: '08:00',
    end: '09:00',
    durationMin: '30',
    qualificationId: '',
  });
  const [assignee, setAssignee] = useState(UNASSIGNED);
  const [instructions, setInstructions] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    let active = true;
    void getSupabase()
      .from('clients')
      .select('id, full_name')
      .eq('team_id', data.team.id)
      .eq('is_active', true)
      .order('full_name')
      .then(({ data: rows, error: loadError }) => {
        if (!active) return;
        if (loadError) toast(fi.networkError, 'error');
        setClients(rows ?? []);
      });
    return () => {
      active = false;
    };
  }, [data.team.id, toast]);

  async function submit(event: FormEvent) {
    event.preventDefault();
    if (clientId === '') {
      setError(fi.visitForm.chooseClientFirst);
      return;
    }
    const durationMin = Number(times.durationMin);
    const problem = validateVisitTimes(times.start, times.end, durationMin);
    if (problem) {
      setError(fi.visitForm.problem[problem]);
      return;
    }
    setError(null);
    setBusy(true);
    try {
      const { data: row, error: rpcError } = await getSupabase().rpc('create_visit', {
        p_client_id: clientId,
        p_visit_date: data.date,
        p_window_start: times.start,
        p_window_end: times.end,
        p_duration_min: durationMin,
        p_required_qualification_id: times.qualificationId || undefined,
        p_instructions: instructions.trim() || undefined,
        p_assignee: assignee || undefined,
      });
      if (rpcError || !row) {
        if (rpcError?.code === 'KO422') setError(fi.visitForm.rejected);
        else toast(fi.genericError, 'error');
        return;
      }
      const clientName = clients?.find((c) => c.id === clientId)?.full_name ?? '—';
      onCreated(row, clientName);
      toast(fi.visitForm.created(clientName), 'success');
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
            {fi.visitForm.newTitle}
          </h2>
          <p className="text-sm text-slate-800">
            {data.team.name} · {formatDateFi(data.date)}
          </p>
        </div>
        <button
          type="button"
          onClick={onClose}
          className="rounded-md border border-slate-300 px-3 py-1.5 text-sm font-medium hover:bg-slate-100"
        >
          {fi.close}
        </button>
      </header>

      <form onSubmit={submit} noValidate className="flex min-h-0 flex-1 flex-col">
        <fieldset disabled={busy} className="flex-1 space-y-4 overflow-y-auto px-5 py-4">
          <label className="block text-sm font-medium text-slate-900">
            {fi.visitForm.client}
            <select
              value={clientId}
              onChange={(e) => setClientId(e.target.value)}
              disabled={clients === null || clients.length === 0}
              className={inputClass}
            >
              <option value="">{clients === null ? fi.loading : fi.visitForm.chooseClient}</option>
              {(clients ?? []).map((c) => (
                <option key={c.id} value={c.id}>
                  {c.full_name}
                </option>
              ))}
            </select>
          </label>
          {clients !== null && clients.length === 0 && (
            <p className="text-sm text-slate-700">{fi.visitForm.noClients}</p>
          )}

          <VisitTimeFields
            values={times}
            onChange={setTimes}
            qualifications={data.qualifications}
            durationMin={VISIT_DURATION_MIN}
            durationMax={VISIT_DURATION_MAX}
          />

          <label className="block text-sm font-medium text-slate-900">
            {fi.visitForm.assignee}
            <select
              value={assignee}
              onChange={(e) => setAssignee(e.target.value)}
              className={inputClass}
            >
              <option value={UNASSIGNED}>{fi.board.unassigned}</option>
              {data.employees.map((e) => (
                <option key={e.id} value={e.id}>
                  {e.name}
                  {e.shift ? '' : ` (${fi.board.notOnShift.toLowerCase()})`}
                </option>
              ))}
            </select>
          </label>

          <label className="block text-sm font-medium text-slate-900">
            {fi.visitForm.instructions}
            <textarea
              rows={4}
              value={instructions}
              onChange={(e) => setInstructions(e.target.value)}
              className={inputClass}
            />
            <span className="mt-1 block text-xs font-normal text-slate-600">
              {fi.visitForm.instructionsHint}
            </span>
          </label>

          {error && (
            <p role="alert" className="rounded-md bg-red-50 p-3 text-sm text-red-900">
              {error}
            </p>
          )}
        </fieldset>

        <footer className="flex items-center gap-2 border-t border-slate-200 px-5 py-4">
          <button
            type="submit"
            disabled={busy || clients === null}
            className="rounded-md bg-indigo-700 px-4 py-2 text-sm font-semibold text-white hover:bg-indigo-800 disabled:opacity-50"
          >
            {busy ? fi.visitForm.creating : fi.visitForm.create}
          </button>
          <button
            type="button"
            onClick={onClose}
            className="rounded-md border border-slate-300 px-3 py-2 text-sm font-medium hover:bg-slate-100"
          >
            {fi.cancel}
          </button>
        </footer>
      </form>
    </aside>
  );
}
