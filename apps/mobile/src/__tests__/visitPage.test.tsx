import { fireEvent, render, screen } from '@testing-library/react-native';
import { NoteList } from '@/components/NoteList';
import { TaskBanner, VisitHeader, VisitStats } from '@/components/VisitHeader';
import { fi } from '@/lib/fi';
import type { Visit } from '@/lib/visits';

// 2026-12-16 is a winter day: Helsinki is UTC+2, so 06:00Z = 08:00 local.
function visit(overrides: Partial<Visit> = {}): Visit {
  return {
    id: 'v1',
    clientId: 'c1',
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

describe('VisitHeader', () => {
  it('shows the client, the day and window and the status, and opens the client menu', async () => {
    const onOpenClient = jest.fn();
    await render(
      <VisitHeader visit={visit()} clientName="Helmi Saarinen" onOpenClient={onOpenClient} />,
    );
    expect(screen.getByText('Helmi Saarinen')).toBeTruthy();
    expect(screen.getByText('HS')).toBeTruthy();
    expect(screen.getByText('ke 16.12. · 08:00–08:45')).toBeTruthy();
    expect(screen.getByText(fi.status.planned)).toBeTruthy();

    await fireEvent.press(screen.getByLabelText(`Helmi Saarinen. ${fi.visit.openClient}`));
    expect(onOpenClient).toHaveBeenCalledTimes(1);
  });

  it('offers no client menu when the client is not shown', async () => {
    await render(<VisitHeader visit={visit()} clientName={null} onOpenClient={null} />);
    expect(screen.getByText(fi.list.futureVisit)).toBeTruthy();
    expect(screen.queryByRole('button')).toBeNull();
  });
});

describe('VisitStats', () => {
  it('shows the actual start, duration and end of a done visit', async () => {
    await render(
      <VisitStats
        visit={visit({
          status: 'done',
          startedAt: '2026-12-16T04:50:00.000Z',
          endedAt: '2026-12-16T05:50:00.000Z',
        })}
      />,
    );
    expect(screen.getByText('06:50')).toBeTruthy();
    expect(screen.getByText('1 h')).toBeTruthy();
    expect(screen.getByText('07:50')).toBeTruthy();
  });

  it('shows the planned duration before the visit', async () => {
    await render(<VisitStats visit={visit()} />);
    expect(screen.getByText('30 min')).toBeTruthy();
    expect(screen.getAllByText('–')).toHaveLength(2);
  });
});

describe('TaskBanner', () => {
  it('celebrates when every task is done', async () => {
    await render(<TaskBanner done={3} total={3} />);
    expect(screen.getByText(fi.visit.allTasksDone)).toBeTruthy();
  });

  it('counts the open tasks, and shows nothing without tasks', async () => {
    const { rerender } = await render(<TaskBanner done={1} total={3} />);
    expect(screen.getByText('Tehtävät 1/3 tehty')).toBeTruthy();
    await rerender(<TaskBanner done={0} total={0} />);
    expect(screen.toJSON()).toBeNull();
  });
});

describe('NoteList', () => {
  it('shows each note with its author and time', async () => {
    await render(
      <NoteList
        notes={[
          {
            id: 'n1',
            body: 'Palovaroitin testattu.',
            authorName: 'Elina Korhonen',
            createdAt: '2026-12-14T05:28:00.000Z',
          },
        ]}
        empty={fi.visit.noNotes}
      />,
    );
    expect(screen.getByText('Palovaroitin testattu.')).toBeTruthy();
    expect(screen.getByText('Elina Korhonen · 14.12.2026 klo 07:28')).toBeTruthy();
  });

  it('says when there are none', async () => {
    await render(<NoteList notes={[]} empty={fi.visit.noNotes} />);
    expect(screen.getByText(fi.visit.noNotes)).toBeTruthy();
  });
});
