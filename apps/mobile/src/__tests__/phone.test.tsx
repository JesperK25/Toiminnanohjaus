import { fireEvent, render, screen } from '@testing-library/react-native';
import PhoneScreen from '@/app/(auth)/phone';
import { fi } from '@/lib/fi';
import { routeForNotification } from '@/lib/notificationRoutes';

const mockSignInWithOtp = jest.fn();
const mockPush = jest.fn();

jest.mock('@/lib/supabase', () => ({
  supabase: {
    auth: { signInWithOtp: (...args: unknown[]) => mockSignInWithOtp(...args) },
    rpc: jest.fn(),
  },
}));

jest.mock('expo-router', () => ({
  useRouter: () => ({ push: mockPush, back: jest.fn() }),
}));

jest.mock('react-native-safe-area-context', () => {
  const { View } = jest.requireActual('react-native');
  return { SafeAreaView: View };
});

beforeEach(() => {
  jest.clearAllMocks();
});

describe('PhoneScreen', () => {
  it('rejects a number that cannot be valid without calling the server', async () => {
    await render(<PhoneScreen />);

    await fireEvent.changeText(screen.getByLabelText(fi.login.phoneLabel), '12345');
    await fireEvent.press(screen.getByText(fi.login.sendCode));

    expect(await screen.findByText(fi.login.invalidPhone)).toBeTruthy();
    expect(mockSignInWithOtp).not.toHaveBeenCalled();
  });

  it('normalises the number, never creates a user, and moves on to the code step', async () => {
    mockSignInWithOtp.mockResolvedValue({ error: null });
    await render(<PhoneScreen />);

    await fireEvent.changeText(screen.getByLabelText(fi.login.phoneLabel), '040 123 4567');
    await fireEvent.press(screen.getByText(fi.login.sendCode));

    await screen.findByText(fi.login.sendCode);
    expect(mockSignInWithOtp).toHaveBeenCalledWith({
      phone: '+358401234567',
      options: { shouldCreateUser: false },
    });
    expect(mockPush).toHaveBeenCalledWith({
      pathname: '/verify',
      params: { phone: '+358401234567' },
    });
  });

  it('tells a number without access that it has no access', async () => {
    mockSignInWithOtp.mockResolvedValue({
      error: { status: 422, message: 'Signups not allowed for otp' },
    });
    await render(<PhoneScreen />);

    await fireEvent.changeText(screen.getByLabelText(fi.login.phoneLabel), '+44 7700 900999');
    await fireEvent.press(screen.getByText(fi.login.sendCode));

    expect(await screen.findByText(fi.login.notAllowed)).toBeTruthy();
    expect(mockPush).not.toHaveBeenCalled();
  });
});

describe('routeForNotification', () => {
  it('opens the visit, the announcements or the list', () => {
    expect(routeForNotification({ type: 'visit_changed', visit_id: 'abc' })).toBe('/visit/abc');
    expect(routeForNotification({ type: 'visit_changed' })).toBe('/');
    expect(routeForNotification({ type: 'announcement', announcement_id: 'x' })).toBe(
      '/announcements',
    );
    expect(routeForNotification({ type: 'list_published', visit_date: '2026-11-11' })).toBe('/');
    expect(routeForNotification(undefined)).toBe('/');
  });
});
