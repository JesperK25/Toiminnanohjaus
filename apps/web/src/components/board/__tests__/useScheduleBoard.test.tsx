import { act, renderHook, waitFor } from '@testing-library/react';
import type { ReactNode } from 'react';
import { UNASSIGNED } from '@kotiohjaus/shared';
import type { BoardVisit } from '@kotiohjaus/shared';
import { ToastProvider } from '@/components/ui/Toaster';
import type { BoardData, VisitRow } from '@/lib/data/board';
import { boardFromData, boardReducer, useScheduleBoard } from '../useScheduleBoard';

// --- Supabase browser client: only what the hook touches -------------------
const rpc = jest.fn();
const channel = {
  on: jest.fn().mockReturnThis(),
  subscribe: jest.fn().mockReturnThis(),
};
const supabase = {
  rpc,
  realtime: { setAuth: jest.fn().mockResolvedValue(undefined) },
  channel: jest.fn(() => channel),
  removeChannel: jest.fn().mockResolvedValue('ok'),
  from: jest.fn(),
};
jest.mock('@/lib/supabase/client', () => ({ getSupabase: () => supabase }));

const loadBoard = jest.fn();
jest.mock('@/lib/data/board', () => ({
  ...jest.requireActual('@/lib/data/board'),
  loadBoard: (...args: unknown[]) => loadBoard(...args),
}));

// --- Fixtures --------------------------------------------------------------
const ANNA = 'anna';
const BEN = 'ben';

function visit(id: string, overrides: Partial<BoardVisit> = {}): BoardVisit {
  return {
    id,
    clientId: `c-${id}`,
    clientName: `Asiakas ${id}`,
    planId: null,
    windowStart: '2026-11-10T06:00:00.000Z',
    windowEnd: '2026-11-10T06:45:00.000Z',
    durationMin: 30,
    requiredQualificationId: null,
    instructions: 'Ohje',
    tasks: [],
    assignedTo: null,
    sortOrder: 0,
    status: 'planned',
    version: 1,
    ...overrides,
  };
}

function row(v: BoardVisit, overrides: Partial<VisitRow> = {}): VisitRow {
  return {
    id: v.id,
    org_id: 'org',
    team_id: 'team',
    client_id: v.clientId,
    plan_id: v.planId,
    visit_date: '2026-11-10',
    window_start: v.windowStart,
    window_end: v.windowEnd,
    duration_min: v.durationMin,
    required_qualification_id: null,
    instructions: v.instructions,
    tasks: [],
    assigned_to: v.assignedTo,
    sort_order: v.sortOrder,
    status: v.status,
    started_at: null,
    ended_at: null,
    late_alerted_at: null,
    cancel_reason: null,
    version: v.version,
    created_at: '2026-11-09T12:00:00.000Z',
    updated_at: '2026-11-09T12:00:00.000Z',
    ...overrides,
  };
}

function boardData(visits: BoardVisit[]): BoardData {
  return {
    date: '2026-11-10',
    orgId: 'org',
    team: { id: 'team', name: 'Itäinen tiimi' },
    teams: [{ id: 'team', name: 'Itäinen tiimi' }],
    employees: [
      { id: ANNA, name: 'Anna', title: null, shift: null, qualificationIds: [] },
      { id: BEN, name: 'Ben', title: null, shift: null, qualificationIds: [] },
    ],
    qualifications: {},
    clientNames: Object.fromEntries(visits.map((v) => [v.clientId, v.clientName])),
    visits,
    publishedAt: null,
  };
}

const wrapper = ({ children }: { children: ReactNode }) => (
  <ToastProvider>{children}</ToastProvider>
);

beforeEach(() => {
  jest.clearAllMocks();
});

describe('boardReducer', () => {
  it('applies server rows and removals through the shared pure functions', () => {
    const start = boardFromData(boardData([visit('v1'), visit('v2', { assignedTo: ANNA })]));
    expect(start.columns[UNASSIGNED]).toEqual(['v1']);

    const moved = boardReducer(start, {
      type: 'server',
      rows: [visit('v1', { assignedTo: ANNA, sortOrder: 1, version: 2 })],
    });
    expect(moved.columns[ANNA]).toEqual(['v2', 'v1']);
    expect(moved.columns[UNASSIGNED]).toEqual([]);

    const removed = boardReducer(moved, { type: 'remove', ids: ['v2'] });
    expect(removed.columns[ANNA]).toEqual(['v1']);
  });
});

describe('useScheduleBoard.assign', () => {
  it('updates the board immediately, then takes the versions from the server', async () => {
    const v1 = visit('v1');
    let resolveRpc: (value: unknown) => void = () => {};
    rpc.mockReturnValue(new Promise((resolve) => (resolveRpc = resolve)));

    const { result } = renderHook(() => useScheduleBoard(boardData([v1])), { wrapper });

    act(() => result.current.assign('v1', ANNA, 0));

    // Optimistic: the card is already in Anna's column although the RPC has not answered.
    expect(result.current.board.columns[ANNA]).toEqual(['v1']);
    expect(result.current.board.visits.v1?.version).toBe(1);
    await waitFor(() => expect(rpc).toHaveBeenCalledTimes(1));
    expect(rpc).toHaveBeenCalledWith('assign_visit', {
      p_visit_id: 'v1',
      p_assignee: ANNA,
      p_target_index: 0,
      p_expected_version: 1,
    });

    await act(async () => {
      resolveRpc({
        data: [row(v1, { assigned_to: ANNA, sort_order: 0, version: 2 })],
        error: null,
      });
    });
    await waitFor(() => expect(result.current.board.visits.v1?.version).toBe(2));
    expect(result.current.board.columns[ANNA]).toEqual(['v1']);
  });

  it('sends null as the assignee when a visit goes back to the unassigned column', async () => {
    const v1 = visit('v1', { assignedTo: ANNA });
    rpc.mockResolvedValue({ data: [row(v1, { assigned_to: null, version: 2 })], error: null });

    const { result } = renderHook(() => useScheduleBoard(boardData([v1])), { wrapper });
    act(() => result.current.assign('v1', UNASSIGNED, 0));

    await waitFor(() => expect(rpc).toHaveBeenCalled());
    expect(rpc.mock.calls[0][1]).toMatchObject({ p_assignee: null });
  });

  it('rolls back and refetches when the server reports a version conflict', async () => {
    const v1 = visit('v1');
    const fresh = boardData([visit('v1', { assignedTo: BEN, version: 5 })]);
    rpc.mockResolvedValue({ data: null, error: { code: 'KO409', message: 'conflict' } });
    loadBoard.mockResolvedValue(fresh);

    const { result } = renderHook(() => useScheduleBoard(boardData([v1])), { wrapper });
    act(() => result.current.assign('v1', ANNA, 0));
    expect(result.current.board.columns[ANNA]).toEqual(['v1']);

    // Another supervisor had already given the visit to Ben: the board shows the server state.
    await waitFor(() => expect(result.current.board.columns[BEN]).toEqual(['v1']));
    expect(result.current.board.columns[ANNA]).toEqual([]);
    expect(result.current.board.visits.v1?.version).toBe(5);
    expect(loadBoard).toHaveBeenCalledTimes(1);
  });

  it('does not call the server when the card is dropped where it already was', () => {
    const v1 = visit('v1', { assignedTo: ANNA });
    const { result } = renderHook(() => useScheduleBoard(boardData([v1])), { wrapper });
    act(() => result.current.assign('v1', ANNA, 0));
    expect(rpc).not.toHaveBeenCalled();
  });

  it('queues a second move and sends it with the version the first one produced', async () => {
    const v1 = visit('v1');
    rpc
      .mockResolvedValueOnce({ data: [row(v1, { assigned_to: ANNA, version: 2 })], error: null })
      .mockResolvedValueOnce({ data: [row(v1, { assigned_to: BEN, version: 3 })], error: null });

    const { result } = renderHook(() => useScheduleBoard(boardData([v1])), { wrapper });
    act(() => {
      result.current.assign('v1', ANNA, 0);
      result.current.assign('v1', BEN, 0);
    });

    await waitFor(() => expect(rpc).toHaveBeenCalledTimes(2));
    expect(rpc.mock.calls[0][1]).toMatchObject({ p_assignee: ANNA, p_expected_version: 1 });
    expect(rpc.mock.calls[1][1]).toMatchObject({ p_assignee: BEN, p_expected_version: 2 });
    await waitFor(() => expect(result.current.board.visits.v1?.version).toBe(3));
    expect(result.current.board.columns[BEN]).toEqual(['v1']);
  });

  it('joins the private board channel after setting the Realtime auth token', async () => {
    renderHook(() => useScheduleBoard(boardData([visit('v1')])), { wrapper });
    await waitFor(() => expect(supabase.channel).toHaveBeenCalled());
    expect(supabase.realtime.setAuth).toHaveBeenCalled();
    expect(supabase.channel).toHaveBeenCalledWith('board:org:team:2026-11-10', {
      config: { private: true },
    });
  });
});
