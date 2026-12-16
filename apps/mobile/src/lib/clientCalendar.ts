// Grouping and labels for the client calendar. Pure functions, unit-tested.
import { addDays, isoWeekday } from '@kotiohjaus/shared';

const WEEKDAYS = ['ma', 'ti', 'ke', 'to', 'pe', 'la', 'su'] as const;

/** 'ti 22.12.' */
export function shortDateFi(date: string): string {
  const [, month, day] = date.split('-').map(Number);
  return `${WEEKDAYS[isoWeekday(date) - 1]} ${day}.${month}.`;
}

/** '21.12.' */
function dayMonth(date: string): string {
  const [, month, day] = date.split('-').map(Number);
  return `${day}.${month}.`;
}

/**
 * What an unpublished day says instead of the nurse's name. Lists are usually published
 * the day before, so: "Lista julkaistaan 21.12." for a visit on 22.12. Once that day has
 * passed without a list, it just says the list is not published yet.
 */
export function publishLabel(visitDate: string, today: string): string {
  const publishDay = addDays(visitDate, -1);
  return publishDay < today
    ? 'Lista ei ole vielä julkaistu'
    : `Lista julkaistaan ${dayMonth(publishDay)}`;
}

export interface DayGroup<T> {
  date: string;
  /** 'Tänään', 'Huomenna' or 'ti 22.12.' */
  title: string;
  entries: T[];
}

/** Groups entries by day, in order; keeps each day's entries in the order given. */
export function groupByDay<T extends { visitDate: string }>(
  entries: readonly T[],
  today: string,
): DayGroup<T>[] {
  const groups: DayGroup<T>[] = [];
  for (const entry of entries) {
    let group = groups.find((g) => g.date === entry.visitDate);
    if (!group) {
      let title = shortDateFi(entry.visitDate);
      if (entry.visitDate === today) title = 'Tänään';
      else if (entry.visitDate === addDays(today, 1)) title = 'Huomenna';
      group = { date: entry.visitDate, title, entries: [] };
      groups.push(group);
    }
    group.entries.push(entry);
  }
  return groups.sort((a, b) => a.date.localeCompare(b.date));
}
