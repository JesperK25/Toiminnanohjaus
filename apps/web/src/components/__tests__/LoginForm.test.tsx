import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { fi } from '@/lib/fi';
import { LoginForm } from '../LoginForm';

const signInWithOtp = jest.fn();
const verifyOtp = jest.fn();
jest.mock('@/lib/supabase/client', () => ({
  getSupabase: () => ({ auth: { signInWithOtp, verifyOtp } }),
}));

beforeEach(() => {
  jest.clearAllMocks();
});

describe('LoginForm', () => {
  it('rejects a phone number that cannot be valid without calling the server', async () => {
    const user = userEvent.setup();
    render(<LoginForm />);

    await user.type(screen.getByLabelText(fi.login.phoneLabel), '12345');
    await user.click(screen.getByRole('button', { name: fi.login.sendCode }));

    expect(await screen.findByRole('alert')).toHaveTextContent(fi.login.invalidPhone);
    expect(signInWithOtp).not.toHaveBeenCalled();
  });

  it('normalises the number and never asks the server to create a user', async () => {
    signInWithOtp.mockResolvedValue({ error: null });
    const user = userEvent.setup();
    render(<LoginForm />);

    await user.type(screen.getByLabelText(fi.login.phoneLabel), '040 123 4567');
    await user.click(screen.getByRole('button', { name: fi.login.sendCode }));

    expect(signInWithOtp).toHaveBeenCalledWith({
      phone: '+358401234567',
      options: { shouldCreateUser: false },
    });
    expect(await screen.findByLabelText(fi.login.codeLabel)).toBeInTheDocument();
    expect(screen.getByText(fi.login.codeSentTo('+358401234567'))).toBeInTheDocument();
  });

  it('tells a number without access that it has no access', async () => {
    signInWithOtp.mockResolvedValue({
      error: { status: 422, message: 'Signups not allowed for otp' },
    });
    const user = userEvent.setup();
    render(<LoginForm />);

    await user.type(screen.getByLabelText(fi.login.phoneLabel), '+44 7700 900999');
    await user.click(screen.getByRole('button', { name: fi.login.sendCode }));

    expect(await screen.findByRole('alert')).toHaveTextContent(fi.login.notAllowed);
    expect(screen.queryByLabelText(fi.login.codeLabel)).not.toBeInTheDocument();
  });

  it('accepts digits only in the code field and shows an error for a wrong code', async () => {
    signInWithOtp.mockResolvedValue({ error: null });
    verifyOtp.mockResolvedValue({ error: { message: 'Token has expired or is invalid' } });
    const user = userEvent.setup();
    render(<LoginForm />);

    await user.type(screen.getByLabelText(fi.login.phoneLabel), '+44 7700 900002');
    await user.click(screen.getByRole('button', { name: fi.login.sendCode }));

    const code = await screen.findByLabelText(fi.login.codeLabel);
    await user.type(code, '12a34');
    expect(code).toHaveValue('1234');
    await user.click(screen.getByRole('button', { name: fi.login.verify }));
    expect(await screen.findByRole('alert')).toHaveTextContent(fi.login.invalidCode);
    expect(verifyOtp).not.toHaveBeenCalled();

    await user.type(code, '56');
    await user.click(screen.getByRole('button', { name: fi.login.verify }));
    expect(verifyOtp).toHaveBeenCalledWith({
      phone: '+447700900002',
      token: '123456',
      type: 'sms',
    });
    expect(await screen.findByRole('alert')).toHaveTextContent(fi.login.wrongCode);
  });
});
