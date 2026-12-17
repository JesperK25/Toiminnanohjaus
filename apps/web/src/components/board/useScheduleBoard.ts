'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import {
  UNASSIGNED,
  applyServerVisits,
  buildBoard,
  isVersionConflict,
  moveVisit,
  removeVisits,
} from '@kotiohjaus/shared';
import type { Board, BoardVisit, ColumnId } from '@kotiohjaus/shared';
import type { RealtimeChannel } from '@supabase/supabase-js';
import { useToast } from '@/components/ui/Toaster';
import { loadBoard, toBoardVisit } from '@/lib/data/board';
import type { BoardData, VisitRow } from '@/lib/data/board';
import { fi } from '@/lib/fi';
import { getSupabase } from '@/lib/supabase/client';

// ---------------------------------------------------------------------------
// Board state: a reducer over the pure functions in packages/shared.
// ---------------------------------------------------------------------------
export type BoardAction =
  | { type: 'set'; board: Board }
  | { type: 'server'; rows: BoardVisit[] }
  | { type: 'remove'; ids: string[] };

export function boardReducer(board: Board, action: BoardAction): Board {
  switch (action.type) {
    case 'set':
      return action.board;
    case 'server':
      return applyServerVisits(board, action.rows);
    case 'remove':
      return removeVisits(board, action.ids);
  }
}

export function boardFromData(data: BoardData): Board {
  return buildBoard(
    data.visits,
    data.employees.map((e) => e.id),
  );
}

function columnName(data: BoardData, column: ColumnId): string {
  if (column === UNASSIGNED) return fi.board.unassigned;
  return data.employees.find((e) => e.id === column)?.name ?? '';
}

interface BroadcastChange {
  payload?: { record?: VisitRow | null; old_record?: VisitRow | null };
}

/**
 * All state of the schedule board:
 *  - `assign` moves a visit optimistically and rolls back on failure,
 *  - Realtime keeps the board in sync with other supervisors,
 *  - `refetch` reloads everything after a conflict.
 */
export function useScheduleBoard(initial: BoardData) {
  const { toast, announce } = useToast();
  const [data, setData] = useState(initial);
  const [board, setBoard] = useState(() => boardFromData(initial));
  const [publishedAt, setPublishedAt] = useState(initial.publishedAt);
  const [connected, setConnected] = useState(false);

  // The newest board, updated synchronously. Queued RPCs and Realtime handlers run between
  // renders, so they cannot rely on the `board` value captured by a render.
  const boardRef = useRef(board);
  const dataRef = useRef(data);
  useEffect(() => {
    dataRef.current = data;
  }, [data]);

  const apply = useCallback((action: BoardAction) => {
    const next = boardReducer(boardRef.current, action);
    boardRef.current = next;
    setBoard(next);
  }, []);

  // RPCs run one at a time, so a second drag always sends the version the first one produced.
  const queue = useRef<Promise<void>>(Promise.resolve());
  // How many moves of each visit are still on their way to the server.
  const pendingMoves = useRef(new Map<string, number>());

  const refetch = useCallback(async () => {
    const current = dataRef.current;
    try {
      const fresh = await loadBoard(getSupabase(), {
        orgId: current.orgId,
        date: current.date,
        teamId: current.team.id,
      });
      if (!fresh) return;
      dataRef.current = fresh;
      setData(fresh);
      setPublishedAt(fresh.publishedAt);
      apply({ type: 'set', board: boardFromData(fresh) });
    } catch {
      toast(fi.networkError, 'error');
    }
  }, [apply, toast]);

  const applyRows = useCallback(
    (rows: VisitRow[], newClientNames?: Record<string, string>) => {
      if (newClientNames) {
        dataRef.current = {
          ...dataRef.current,
          clientNames: { ...dataRef.current.clientNames, ...newClientNames },
        };
      }
      const names = dataRef.current.clientNames;
      const current = boardRef.current;
      apply({
        type: 'server',
        rows: rows.map((r) => {
          const optimistic = current.visits[r.id];
          const visit = toBoardVisit(r, names[r.client_id] ?? optimistic?.clientName ?? '—');
          // A newer move of this visit is still queued: keep showing the card where the user
          // put it, but take the new version so that the queued move is sent correctly.
          if (optimistic && (pendingMoves.current.get(r.id) ?? 0) > 0) {
            return { ...visit, assignedTo: optimistic.assignedTo, sortOrder: optimistic.sortOrder };
          }
          return visit;
        }),
      });
    },
    [apply],
  );

  const assign = useCallback(
    (visitId: string, toColumn: ColumnId, toIndex: number) => {
      const snapshot = boardRef.current;
      const result = moveVisit(snapshot, visitId, toColumn, toIndex);
      if (!result.ok || !result.changed) return;

      // 1. Update the UI immediately.
      apply({ type: 'set', board: result.board });
      const moved = result.board.visits[visitId];
      const targetIndex = moved?.sortOrder ?? 0;
      announce(fi.board.moved(moved?.clientName ?? '', columnName(dataRef.current, toColumn)));
      pendingMoves.current.set(visitId, (pendingMoves.current.get(visitId) ?? 0) + 1);

      // 2. Tell the server, after any earlier move has finished.
      queue.current = queue.current.then(async () => {
        const version = boardRef.current.visits[visitId]?.version ?? 0;
        const { data: rows, error } = await getSupabase().rpc('assign_visit', {
          p_visit_id: visitId,
          // The generated types do not mark the argument as nullable; null = unassigned.
          p_assignee: (toColumn === UNASSIGNED ? null : toColumn) as string,
          p_target_index: targetIndex,
          p_expected_version: version,
        });
        pendingMoves.current.set(
          visitId,
          Math.max(0, (pendingMoves.current.get(visitId) ?? 1) - 1),
        );

        if (error) {
          // 3. Roll back, tell the user, and reload so the board matches the server again.
          pendingMoves.current.clear();
          apply({ type: 'set', board: snapshot });
          toast(isVersionConflict(error) ? fi.board.conflict : fi.board.moveFailed, 'error');
          await refetch();
          return;
        }
        // 4. Replace the affected rows with the server's rows (new versions).
        applyRows(rows ?? []);
      });
    },
    [announce, apply, applyRows, refetch, toast],
  );

  // Realtime: private Broadcast channel, authorised by RLS on realtime.messages.
  const topic = `board:${data.orgId}:${data.team.id}:${data.date}`;
  useEffect(() => {
    const supabase = getSupabase();
    let cancelled = false;
    let channel: RealtimeChannel | null = null;

    const onChange = (message: BroadcastChange) => {
      const row = message.payload?.record;
      if (!row) return;
      if (dataRef.current.clientNames[row.client_id] !== undefined) {
        applyRows([row]);
        return;
      }
      // A visit for a client that was not on the board yet: look the name up once.
      void supabase
        .from('clients')
        .select('id, full_name')
        .eq('id', row.client_id)
        .maybeSingle()
        .then(({ data: client }) => {
          if (client) {
            dataRef.current = {
              ...dataRef.current,
              clientNames: { ...dataRef.current.clientNames, [client.id]: client.full_name },
            };
          }
          applyRows([row]);
        });
    };

    const onDelete = (message: BroadcastChange) => {
      const id = message.payload?.old_record?.id;
      if (id) apply({ type: 'remove', ids: [id] });
    };

    const onPublished = (message: { payload?: { published_at?: string } }) => {
      if (message.payload?.published_at) setPublishedAt(message.payload.published_at);
    };

    void (async () => {
      // A private channel is joined with the user's JWT, so set it before subscribing.
      await supabase.realtime.setAuth();
      if (cancelled) return;
      channel = supabase
        .channel(topic, { config: { private: true } })
        .on('broadcast', { event: 'INSERT' }, onChange)
        .on('broadcast', { event: 'UPDATE' }, onChange)
        .on('broadcast', { event: 'DELETE' }, onDelete)
        .on('broadcast', { event: 'list_published' }, onPublished)
        .subscribe((status) => {
          if (!cancelled) setConnected(status === 'SUBSCRIBED');
        });
    })();

    return () => {
      cancelled = true;
      setConnected(false);
      if (channel) void supabase.removeChannel(channel);
    };
  }, [topic, apply, applyRows]);

  return { data, board, publishedAt, setPublishedAt, connected, assign, applyRows, refetch };
}
