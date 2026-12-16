import { fireEvent, render, screen } from '@testing-library/react-native';
import { DayHeader, DayStatus } from '@/components/DayHeader';
import { DayVisitCard, visitTimeText } from '@/components/DayVisitCard';
import { summarizeDay } from '@/lib/daySummary';
import { fi } from '@/lib/fi';
import type { ClientSummary, Visit } from '@/lib/visits';

// 2026-12-16 is a winter day: Helsinki is UTC+2, so 06:00Z = 08:00 local.
function visit(overrides: Partial<Visit> & { id: string }): Visit {
  return {
    clientId: `client-${overrides.id}`,
    teamId: 'team',
    visitDate: '2026-12-16',
    windowStart: '2026-12-16T06:00:00.000Z',
    windowEnd: '2026-12-16T06:45:00.000Z',
    durationMin: 30,
    instructions: null,
    tasks: [],
    sortOrder: 0,
    status: 'planned',
    startedAt: null,
    endedAt: null,
    version: 1,
    ...overrides,
  };
}

const helmi: ClientSummary = {
  id: 'client-a',
  fullName: 'Helmi Saarinen',
  streetAddress: 'Koivukuja 3 A 4',
  postalCode: '01230',
  city: 'Mallila',
};

describe('DayHeader', () => {
  const shift = { startsAt: '2026-12-16T05:00:00.000Z', endsAt: '2026-12-16T13:00:00.000Z' };

  it('shows the day, team, shift and progress in Helsinki time', async () => {
    const summary = summarizeDay([
      visit({
        id: 'a',
        status: 'done',
        startedAt: '2026-12-16T06:05:00.000Z',
        endedAt: '2026-12-16T06:37:00.000Z',
      }),
      visit({ id: 'b', durationMin: 45, sortOrder: 1 }),
    ]);
    await render(
      <DayHeader
        isToday
        date="2026-12-16"
        firstName="Elina"
        teamName="Itäinen tiimi"
        shift={shift}
        summary={summary}
        onShowToday={jest.fn()}
        onShowTomorrow={jest.fn()}
      />,
    );

    expect(screen.getByText(fi.list.today)).toBeTruthy();
    expect(screen.getByText('keskiviikko 16. joulukuuta')).toBeTruthy();
    expect(screen.getByText('Hei Elina')).toBeTruthy();
    expect(screen.getByText('Itäinen tiimi')).toBeTruthy();
    expect(screen.getByText('07:00–15:00')).toBeTruthy();
    expect(screen.getByText('1/2 tehty')).toBeTruthy();
    expect(screen.getByText('Toteutunut 32 min / suunniteltu 1 h 15 min')).toBeTruthy();
  });

  it('moves between today and tomorrow only', async () => {
    const onShowToday = jest.fn();
    const onShowTomorrow = jest.fn();
    const props = {
      date: '2026-12-16',
      firstName: null,
      teamName: null,
      shift: null,
      summary: summarizeDay([]),
      onShowToday,
      onShowTomorrow,
    };

    const { rerender } = await render(<DayHeader isToday {...props} />);
    expect(screen.queryByLabelText(fi.list.previousDay)).toBeNull();
    expect(screen.getByText(fi.list.noShift)).toBeTruthy();
    await fireEvent.press(screen.getByLabelText(fi.list.nextDay));
    expect(onShowTomorrow).toHaveBeenCalledTimes(1);

    await rerender(<DayHeader isToday={false} {...props} date="2026-12-17" />);
    expect(screen.getByText(fi.list.tomorrow)).toBeTruthy();
    expect(screen.queryByLabelText(fi.list.nextDay)).toBeNull();
    await fireEvent.press(screen.getByLabelText(fi.list.previousDay));
    expect(onShowToday).toHaveBeenCalledTimes(1);
  });
});

describe('DayStatus', () => {
  it('celebrates a finished day', async () => {
    const summary = summarizeDay([
      visit({
        id: 'a',
        status: 'done',
        startedAt: '2026-12-16T06:00:00.000Z',
        endedAt: '2026-12-16T06:30:00.000Z',
      }),
    ]);
    await render(<DayStatus summary={summary} isToday />);
    expect(screen.getByText(`✓  ${fi.list.allDone}`)).toBeTruthy();
  });

  it('names the next visit, or the first one tomorrow', async () => {
    const summary = summarizeDay([visit({ id: 'a' })]);
    const { rerender } = await render(<DayStatus summary={summary} isToday />);
    expect(screen.getByText('Seuraava käynti klo 08:00')).toBeTruthy();
    await rerender(<DayStatus summary={summary} isToday={false} />);
    expect(screen.getByText('Ensimmäinen käynti klo 08:00')).toBeTruthy();
  });

  it('shows nothing for an empty day', async () => {
    await render(<DayStatus summary={summarizeDay([])} isToday />);
    expect(screen.toJSON()).toBeNull();
  });
});

describe('DayVisitCard', () => {
  it('shows the client, the window and the status, and opens the visit', async () => {
    const onPress = jest.fn();
    await render(<DayVisitCard visit={visit({ id: 'a' })} client={helmi} onPress={onPress} />);
    expect(screen.getByText('Helmi Saarinen')).toBeTruthy();
    expect(screen.getByText('HS')).toBeTruthy();
    expect(screen.getByText('08:00–08:45')).toBeTruthy();
    expect(screen.getByText('Koivukuja 3 A 4, Mallila')).toBeTruthy();
    expect(screen.getByText(fi.status.planned)).toBeTruthy();

    await fireEvent.press(screen.getByRole('button'));
    expect(onPress).toHaveBeenCalledTimes(1);
  });

  it('shows the actual times of a done visit', () => {
    expect(
      visitTimeText(
        visit({
          id: 'a',
          status: 'done',
          startedAt: '2026-12-16T06:34:00.000Z',
          endedAt: '2026-12-16T06:55:00.000Z',
        }),
      ),
    ).toBe('Tehty 08:34–08:55');
    expect(
      visitTimeText(
        visit({ id: 'b', status: 'in_progress', startedAt: '2026-12-16T07:02:00.000Z' }),
      ),
    ).toBe('Aloitettu klo 09:02');
  });

  it('shows a cancelled visit without its client', async () => {
    await render(
      <DayVisitCard
        visit={visit({ id: 'c', status: 'cancelled' })}
        client={undefined}
        onPress={jest.fn()}
      />,
    );
    expect(screen.getByText(fi.list.futureVisit)).toBeTruthy();
    expect(screen.getByText(fi.status.cancelled)).toBeTruthy();
    expect(screen.queryByText(/Mallila/)).toBeNull();
  });
});
