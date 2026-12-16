import { fireEvent, render, screen } from '@testing-library/react-native';
import { Linking } from 'react-native';
import type { ClientAttachment, Medication, RiskAssessment } from '@kotiohjaus/shared';
import ClientAttachmentsScreen from '@/app/(app)/client/[id]/attachments';
import ClientCarePlanScreen from '@/app/(app)/client/[id]/care-plan';
import ClientMenuScreen from '@/app/(app)/client/[id]/index';
import ClientMedicationsScreen from '@/app/(app)/client/[id]/medications';
import ClientRisksScreen from '@/app/(app)/client/[id]/risks';
import * as client from '@/lib/client';
import { fi } from '@/lib/fi';

const mockPush = jest.fn();

jest.mock('expo-router', () => ({
  useLocalSearchParams: () => ({ id: 'client-1', name: 'Helmi Saarinen' }),
  useRouter: () => ({ push: mockPush }),
  // Run the focus effect once, as if the screen had just come into view.
  useFocusEffect: (effect: () => void) => jest.requireActual('react').useEffect(effect, [effect]),
}));

jest.mock('@/lib/client', () => ({
  loadClientCarePlan: jest.fn(),
  loadClientMedications: jest.fn(),
  loadClientRisks: jest.fn(),
  loadClientAttachments: jest.fn(),
  openAttachmentUrl: jest.fn(),
}));

const mocked = client as jest.Mocked<typeof client>;

function medication(overrides: Partial<Medication>): Medication {
  return {
    id: 'm1',
    name: 'Testilääke',
    strength: null,
    dose: '1 tabletti',
    times: ['morning'],
    as_needed: false,
    purpose: null,
    instructions: null,
    started_on: '2026-12-01',
    created_by_name: 'Mikael Lahtinen',
    ...overrides,
  };
}

beforeEach(() => {
  jest.clearAllMocks();
});

describe('client menu', () => {
  it('opens every section, the four care records included', async () => {
    await render(<ClientMenuScreen />);
    expect(screen.queryByText('Tulossa')).toBeNull();

    await fireEvent.press(
      screen.getByLabelText(`${fi.client.menu.carePlan}. ${fi.client.menuHint.carePlan}`),
    );
    expect(mockPush).toHaveBeenLastCalledWith({
      pathname: '/client/[id]/care-plan',
      params: { id: 'client-1' },
    });

    await fireEvent.press(
      screen.getByLabelText(`${fi.client.menu.attachments}. ${fi.client.menuHint.attachments}`),
    );
    expect(mockPush).toHaveBeenLastCalledWith({
      pathname: '/client/[id]/attachments',
      params: { id: 'client-1' },
    });
  });
});

describe('care plan', () => {
  it('shows the goals and each area with its actions', async () => {
    mocked.loadClientCarePlan.mockResolvedValue({
      plan: {
        id: 'p1',
        version: 2,
        goals: 'Helmi asuu kotona turvallisesti.',
        sections: [{ area: 'nutrition', need: 'Paino laskenut', actions: 'Punnitus maanantaisin' }],
        review_date: null,
        created_by_name: 'Mikael Lahtinen',
        created_at: '2026-12-04T15:56:00Z',
      },
    });
    await render(<ClientCarePlanScreen />);
    expect(await screen.findByText('Helmi asuu kotona turvallisesti.')).toBeTruthy();
    expect(screen.getByText('Ravitsemus')).toBeTruthy();
    expect(screen.getByText('Punnitus maanantaisin')).toBeTruthy();
    expect(screen.getByText(/^Versio 2 · Mikael Lahtinen/)).toBeTruthy();
    expect(mocked.loadClientCarePlan).toHaveBeenCalledWith('client-1');
  });

  it('says so when there is no plan, and when the menu is closed', async () => {
    mocked.loadClientCarePlan.mockResolvedValueOnce({ plan: null });
    const { unmount } = await render(<ClientCarePlanScreen />);
    expect(await screen.findByText(fi.client.carePlanEmpty)).toBeTruthy();
    await unmount();

    mocked.loadClientCarePlan.mockResolvedValueOnce(null);
    await render(<ClientCarePlanScreen />);
    expect(await screen.findByText(fi.client.closed)).toBeTruthy();
  });
});

describe('medications', () => {
  it('lists regular medications before the as-needed ones', async () => {
    mocked.loadClientMedications.mockResolvedValue([
      medication({ id: 'a', name: 'Parasetamoli', times: [], as_needed: true }),
      medication({ id: 'b', name: 'Levotyroksiini', instructions: 'Tyhjään vatsaan.' }),
    ]);
    await render(<ClientMedicationsScreen />);
    expect(await screen.findByText('Levotyroksiini')).toBeTruthy();
    expect(screen.getByText('Tyhjään vatsaan.')).toBeTruthy();
    expect(screen.getByText('Tarvittaessa')).toBeTruthy();

    const texts = screen.getAllByText(/Levotyroksiini|Parasetamoli/).map((n) => n.props.children);
    expect(texts.flat().filter((t) => typeof t === 'string' && t !== '')).toEqual([
      'Levotyroksiini',
      'Parasetamoli',
    ]);
  });
});

describe('risks', () => {
  it('writes out each level, not only its colour', async () => {
    const assessment: RiskAssessment = {
      id: 'r1',
      version: 1,
      items: [{ category: 'falls', level: 'high', measures: 'Rollaattori aina lähellä.' }],
      summary: null,
      next_review: null,
      assessed_by_name: 'Mikael Lahtinen',
      assessed_at: '2026-12-04T15:56:00Z',
    };
    mocked.loadClientRisks.mockResolvedValue({ assessment });
    await render(<ClientRisksScreen />);
    expect(await screen.findByText('Kaatuminen')).toBeTruthy();
    expect(screen.getByText('Riski: Suuri')).toBeTruthy();
    expect(screen.getByText('Rollaattori aina lähellä.')).toBeTruthy();
  });
});

describe('attachments', () => {
  const attachment: ClientAttachment = {
    id: 'att-1',
    title: 'Hoitoneuvottelun muistio',
    file_name: 'muistio.pdf',
    mime_type: 'application/pdf',
    size_bytes: 2048,
    uploaded_by_name: 'Mikael Lahtinen',
    created_at: '2026-12-04T15:56:00Z',
  };

  it('opens a file through the signed link', async () => {
    mocked.loadClientAttachments.mockResolvedValue([attachment]);
    mocked.openAttachmentUrl.mockResolvedValue('http://example.test/signed');
    const openURL = jest.spyOn(Linking, 'openURL').mockResolvedValue(undefined);

    await render(<ClientAttachmentsScreen />);
    expect(await screen.findByText('Hoitoneuvottelun muistio')).toBeTruthy();
    expect(screen.getByText('muistio.pdf · 2 kt')).toBeTruthy();

    await fireEvent.press(screen.getByText(fi.client.attachmentOpen));
    expect(mocked.openAttachmentUrl).toHaveBeenCalledWith('att-1');
    expect(openURL).toHaveBeenCalledWith('http://example.test/signed');
  });

  it('says so when a file cannot be opened', async () => {
    mocked.loadClientAttachments.mockResolvedValue([attachment]);
    mocked.openAttachmentUrl.mockRejectedValue(new Error('offline'));

    await render(<ClientAttachmentsScreen />);
    await fireEvent.press(await screen.findByText(fi.client.attachmentOpen));
    expect(await screen.findByText(fi.client.attachmentError)).toBeTruthy();
  });
});
