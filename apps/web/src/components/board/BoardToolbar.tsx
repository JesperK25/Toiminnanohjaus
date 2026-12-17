'use client';

import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useState } from 'react';
import {
  addDays,
  copyPreviousWeek,
  formatDateFi,
  helsinkiTime,
  isValidDateString,
} from '@kotiohjaus/shared';
import type { Board } from '@kotiohjaus/shared';
import { useToast } from '@/components/ui/Toaster';
import type { BoardData, VisitRow } from '@/lib/data/board';
import { fi } from '@/lib/fi';
import { getSupabase } from '@/lib/supabase/client';

interface BoardToolbarProps {
  data: BoardData;
  board: Board;
  today: string;
  publishedAt: string | null;
  connected: boolean;
  unassignedCount: number;
  onPublished: (publishedAt: string) => void;
  onRows: (rows: VisitRow[]) => void;
  onRefetch: () => Promise<void>;
  onAddVisit: () => void;
}

const buttonClass =
  'rounded-md border border-slate-300 bg-white px-3 py-2 text-sm font-medium text-slate-900 ' +
  'hover:bg-slate-100 disabled:cursor-not-allowed disabled:opacity-50 ' +
  'focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-indigo-600';

const primaryClass =
  'rounded-md bg-indigo-700 px-3 py-2 text-sm font-semibold text-white hover:bg-indigo-800 ' +
  'disabled:cursor-not-allowed disabled:opacity-50 ' +
  'focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-indigo-600';

export function BoardToolbar({
  data,
  board,
  today,
  publishedAt,
  connected,
  unassignedCount,
  onPublished,
  onRows,
  onRefetch,
  onAddVisit,
}: BoardToolbarProps) {
  const router = useRouter();
  const { toast } = useToast();
  const [busy, setBusy] = useState<'publish' | 'copy' | 'generate' | null>(null);

  const href = (date: string, teamId = data.team.id) => `/schedule/${date}?team=${teamId}`;
  const isPast = data.date < today;

  async function publish() {
    if (
      unassignedCount > 0 &&
      !window.confirm(fi.board.publishConfirmUnassigned(unassignedCount))
    ) {
      return;
    }
    setBusy('publish');
    try {
      const { data: result, error } = await getSupabase().functions.invoke<{
        published_at: string;
        employees: unknown[];
        push: { sent: number };
      }>('publish-list', { body: { team_id: data.team.id, visit_date: data.date } });
      if (error || !result) {
        toast(fi.genericError, 'error');
        return;
      }
      onPublished(result.published_at);
      toast(fi.board.publishDone(result.employees.length, result.push.sent), 'success');
    } finally {
      setBusy(null);
    }
  }

  async function copyPrevious() {
    const previousDate = addDays(data.date, -7);
    if (!window.confirm(fi.board.copyConfirm(formatDateFi(previousDate)))) return;
    setBusy('copy');
    try {
      const supabase = getSupabase();
      const { data: previous, error } = await supabase
        .from('visits')
        .select('plan_id, assigned_to, sort_order')
        .eq('team_id', data.team.id)
        .eq('visit_date', previousDate);
      if (error) {
        toast(fi.genericError, 'error');
        return;
      }

      const items = copyPreviousWeek(
        Object.values(board.visits),
        (previous ?? []).map((p) => ({
          planId: p.plan_id,
          assignedTo: p.assigned_to,
          sortOrder: p.sort_order,
        })),
        data.employees.filter((e) => e.shift !== null).map((e) => e.id),
      );
      if (items.length === 0) {
        toast(fi.board.copyNothing, 'info');
        return;
      }

      const { data: rows, error: rpcError } = await supabase.rpc('bulk_assign', {
        p_team_id: data.team.id,
        p_visit_date: data.date,
        p_items: items.map((i) => ({
          visit_id: i.visitId,
          assignee: i.assignee,
          expected_version: i.expectedVersion,
        })),
      });
      if (rpcError) {
        toast(rpcError.code === 'KO409' ? fi.board.conflict : fi.genericError, 'error');
        await onRefetch();
        return;
      }
      onRows(rows ?? []);
      toast(fi.board.copyDone(items.length), 'success');
    } finally {
      setBusy(null);
    }
  }

  async function generate() {
    setBusy('generate');
    try {
      const { data: count, error } = await getSupabase().rpc('generate_visits', {
        p_from: data.date,
        p_to: addDays(data.date, 6),
        p_team_id: data.team.id,
      });
      if (error) {
        toast(fi.genericError, 'error');
        return;
      }
      toast(fi.board.generateDone(count ?? 0), 'success');
      await onRefetch();
    } finally {
      setBusy(null);
    }
  }

  return (
    <div className="flex flex-wrap items-end gap-x-6 gap-y-3 border-b border-slate-200 bg-white px-4 py-3">
      <nav aria-label={fi.board.date} className="flex items-center gap-2">
        <Link
          href={href(addDays(data.date, -1))}
          className={buttonClass}
          aria-label={fi.board.previousDay}
        >
          ←
        </Link>
        <Link href={href(today)} className={buttonClass}>
          {fi.board.today}
        </Link>
        <Link
          href={href(addDays(data.date, 1))}
          className={buttonClass}
          aria-label={fi.board.nextDay}
        >
          →
        </Link>
        <label className="ml-1 flex flex-col text-xs text-slate-700">
          <span className="sr-only">{fi.board.date}</span>
          <input
            type="date"
            value={data.date}
            onChange={(e) => {
              if (isValidDateString(e.target.value)) router.push(href(e.target.value));
            }}
            className="rounded-md border border-slate-300 px-2 py-2 text-sm text-slate-900"
          />
        </label>
        <h1 className="ml-2 text-lg font-semibold text-slate-950">{formatDateFi(data.date)}</h1>
      </nav>

      <label className="flex items-center gap-2 text-sm text-slate-800">
        {fi.board.team}
        <select
          value={data.team.id}
          onChange={(e) => router.push(href(data.date, e.target.value))}
          className="rounded-md border border-slate-300 bg-white px-2 py-2 text-sm text-slate-900"
        >
          {data.teams.map((t) => (
            <option key={t.id} value={t.id}>
              {t.name}
            </option>
          ))}
        </select>
      </label>

      <div className="ml-auto flex flex-wrap items-center gap-2">
        <span
          className={`text-xs ${connected ? 'text-emerald-800' : 'text-slate-600'}`}
          title={connected ? fi.board.live : fi.board.offline}
        >
          <span aria-hidden="true">{connected ? '● ' : '○ '}</span>
          {connected ? fi.board.live : fi.board.offline}
        </span>

        <button
          type="button"
          className={buttonClass}
          disabled={busy !== null || isPast}
          title={isPast ? fi.board.addVisitPast : undefined}
          onClick={onAddVisit}
        >
          {fi.board.addVisit}
        </button>
        <button type="button" className={buttonClass} disabled={busy !== null} onClick={generate}>
          {fi.board.generate}
        </button>
        <button
          type="button"
          className={buttonClass}
          disabled={busy !== null || unassignedCount === 0}
          onClick={copyPrevious}
        >
          {fi.board.copyPrevious}
        </button>

        <div className="flex items-center gap-2">
          <span
            className={`text-sm font-medium ${publishedAt ? 'text-emerald-800' : 'text-slate-700'}`}
            data-testid="publish-state"
          >
            {publishedAt ? fi.board.publishedAt(helsinkiTime(publishedAt)) : fi.board.unpublished}
          </span>
          <button
            type="button"
            className={primaryClass}
            disabled={busy !== null || isPast}
            title={isPast ? fi.board.publishPast : undefined}
            onClick={publish}
          >
            {busy === 'publish'
              ? fi.board.publishing
              : publishedAt
                ? fi.board.republish
                : fi.board.publish}
          </button>
        </div>
      </div>
    </div>
  );
}
