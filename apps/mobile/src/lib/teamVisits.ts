// The team list ("Toisten hoitajien käynnit"): colleagues' visits today.
// Pure types and grouping, kept free of native imports so they can be unit-tested.
import type { VisitStatus } from '@kotiohjaus/shared';

/**
 * One colleague's visit, exactly as the get_team_visits RPC returns it. There is
 * deliberately no address, phone, instruction or note here: those stay with the visit's
 * own assignee.
 */
export interface TeamVisit {
  visitId: string;
  assigneeId: string;
  assigneeName: string;
  clientName: string;
  windowStart: string;
  windowEnd: string;
  durationMin: number;
  status: VisitStatus;
  sortOrder: number;
}

export interface TeamSection {
  assigneeId: string;
  assigneeName: string;
  /** In the order the supervisor set on the board. */
  visits: TeamVisit[];
}

/** Groups the visits by colleague, colleagues in alphabetical order (Finnish collation). */
export function groupByAssignee(visits: readonly TeamVisit[]): TeamSection[] {
  const sections = new Map<string, TeamSection>();
  for (const visit of visits) {
    const section = sections.get(visit.assigneeId);
    if (section) {
      section.visits.push(visit);
    } else {
      sections.set(visit.assigneeId, {
        assigneeId: visit.assigneeId,
        assigneeName: visit.assigneeName,
        visits: [visit],
      });
    }
  }

  const result = [...sections.values()];
  for (const section of result) {
    section.visits.sort(
      (a, b) => a.sortOrder - b.sortOrder || a.windowStart.localeCompare(b.windowStart),
    );
  }
  return result.sort(
    (a, b) =>
      a.assigneeName.localeCompare(b.assigneeName, 'fi') ||
      a.assigneeId.localeCompare(b.assigneeId),
  );
}

/** How many of a colleague's visits are finished, for the section header. */
export function doneCount(section: TeamSection): number {
  return section.visits.filter((v) => v.status === 'done').length;
}
