import { render, screen } from '@testing-library/react';
import type { BoardVisit } from '@kotiohjaus/shared';
import type { BoardEmployee } from '@/lib/data/board';
import { fi } from '@/lib/fi';
import { EmployeeHeader, WorkloadMeter } from '../BoardColumn';
import { WarningBadges } from '../VisitCard';

function visit(
  id: string,
  durationMin: number,
  status: BoardVisit['status'] = 'planned',
): BoardVisit {
  return {
    id,
    clientId: `c-${id}`,
    clientName: `Asiakas ${id}`,
    planId: null,
    windowStart: '2026-11-10T06:00:00.000Z',
    windowEnd: '2026-11-10T06:45:00.000Z',
    durationMin,
    requiredQualificationId: null,
    instructions: 'Ohje',
    tasks: [],
    assignedTo: 'anna',
    sortOrder: 0,
    status,
    version: 1,
  };
}

const employee: BoardEmployee = {
  id: 'anna',
  name: 'Anna Esimerkki',
  title: 'Lähihoitaja',
  // 07:00-15:00 Helsinki time in winter.
  shift: {
    userId: 'anna',
    startsAt: '2026-11-10T05:00:00.000Z',
    endsAt: '2026-11-10T13:00:00.000Z',
  },
  qualificationIds: ['q1', 'unknown'],
};

describe('WorkloadMeter', () => {
  it('shows the level as text, not only as colour', () => {
    render(
      <WorkloadMeter
        workload={{ totalMin: 500, shiftMin: 480, ratio: 500 / 480, level: 'over' }}
      />,
    );
    expect(screen.getByText(fi.workloadLevel.over)).toBeInTheDocument();
    expect(screen.getByRole('progressbar')).toHaveAttribute('aria-valuenow', '100');
    expect(screen.getByText(/500 \/ 480 min/)).toBeInTheDocument();
  });
});

describe('EmployeeHeader', () => {
  it('shows the shift in Helsinki time, the qualifications and the workload', () => {
    render(
      <EmployeeHeader
        employee={employee}
        visits={[visit('a', 120), visit('b', 60), visit('c', 300, 'cancelled')]}
        qualifications={{ q1: 'Lääkehoitolupa' }}
      />,
    );
    expect(screen.getByRole('heading', { name: 'Anna Esimerkki' })).toBeInTheDocument();
    expect(screen.getByText(/Vuoro 07:00–15:00/)).toBeInTheDocument();
    expect(screen.getByText('Lääkehoitolupa')).toBeInTheDocument();
    // The cancelled visit does not count.
    expect(screen.getByText(/180 \/ 480 min/)).toBeInTheDocument();
    expect(screen.getByText(fi.workloadLevel.ok)).toBeInTheDocument();
  });

  it('flags an employee who has visits but no shift', () => {
    render(
      <EmployeeHeader
        employee={{ ...employee, shift: null }}
        visits={[visit('a', 30)]}
        qualifications={{}}
      />,
    );
    expect(screen.getByText(fi.board.notOnShift)).toBeInTheDocument();
    expect(screen.getByText(fi.workloadLevel.over)).toBeInTheDocument();
  });
});

describe('WarningBadges', () => {
  it('renders nothing without warnings', () => {
    const { container } = render(<WarningBadges warnings={[]} />);
    expect(container).toBeEmptyDOMElement();
  });

  it('lists every warning in Finnish', () => {
    render(
      <WarningBadges warnings={['overlap', 'missing_qualification', 'missing_instructions']} />,
    );
    expect(screen.getAllByRole('listitem')).toHaveLength(3);
    expect(screen.getByText(fi.warning.overlap)).toBeInTheDocument();
    expect(screen.getByText(fi.warning.missing_qualification)).toBeInTheDocument();
    expect(screen.getByText(fi.warning.missing_instructions)).toBeInTheDocument();
  });
});
