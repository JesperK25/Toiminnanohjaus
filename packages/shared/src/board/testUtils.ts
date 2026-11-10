import { buildBoard } from './buildBoard';
import type { Board, BoardVisit, ShiftInfo } from './types';

/** Test factory. 2026-11-10 is a winter day: Helsinki is UTC+2, so 06:00Z = 08:00 local. */
export function makeVisit(overrides: Partial<BoardVisit> & { id: string }): BoardVisit {
  return {
    clientId: `client-${overrides.id}`,
    clientName: `Client ${overrides.id}`,
    planId: `plan-${overrides.id}`,
    windowStart: '2026-11-10T06:00:00.000Z',
    windowEnd: '2026-11-10T06:45:00.000Z',
    durationMin: 30,
    requiredQualificationId: null,
    instructions: 'Do the thing',
    tasks: [],
    assignedTo: null,
    sortOrder: 0,
    status: 'planned',
    version: 1,
    ...overrides,
  };
}

export function makeShift(userId: string, startsAt: string, endsAt: string): ShiftInfo {
  return { userId, startsAt, endsAt };
}

/** A UTC instant on the test day from 'HH:mm' (UTC). */
export function at(time: string): string {
  return `2026-11-10T${time}:00.000Z`;
}

export function makeBoard(visits: BoardVisit[], employeeIds: string[] = ['anna', 'ben']): Board {
  return buildBoard(visits, employeeIds);
}
