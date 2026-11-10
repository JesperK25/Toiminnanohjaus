'use client';

import { useState } from 'react';
import type { FormEvent } from 'react';
import { isValidOtp, normalizePhone } from '@kotiohjaus/shared';
import { fi } from '@/lib/fi';
import { getSupabase } from '@/lib/supabase/client';

const inputClass =
  'mt-1 w-full rounded-md border border-slate-300 px-3 py-2.5 text-base text-slate-900 ' +
  'focus-visible:outline-2 focus-visible:outline-indigo-600';
const buttonClass =
  'w-full rounded-md bg-indigo-700 px-4 py-2.5 text-base font-semibold text-white hover:bg-indigo-800 ' +
  'disabled:cursor-not-allowed disabled:opacity-60 focus-visible:outline-2 focus-visible:outline-offset-2 ' +
  'focus-visible:outline-indigo-600';

/** Phone OTP sign-in in two steps: request a code, then verify it. */
export function LoginForm() {
  const [step, setStep] = useState<'phone' | 'code'>('phone');
  const [phoneInput, setPhoneInput] = useState('');
  const [phone, setPhone] = useState('');
  const [code, setCode] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  async function requestCode(event: FormEvent) {
    event.preventDefault();
    const normalised = normalizePhone(phoneInput);
    if (!normalised) {
      setError(fi.login.invalidPhone);
      return;
    }
    setBusy(true);
    setError(null);
    try {
      // shouldCreateUser: false - accounts are created by an administrator, never by sign-in.
      const { error: otpError } = await getSupabase().auth.signInWithOtp({
        phone: normalised,
        options: { shouldCreateUser: false },
      });
      if (otpError) {
        setError(otpError.status && otpError.status < 500 ? fi.login.notAllowed : fi.networkError);
        return;
      }
      setPhone(normalised);
      setStep('code');
    } catch {
      setError(fi.networkError);
    } finally {
      setBusy(false);
    }
  }

  async function verify(event: FormEvent) {
    event.preventDefault();
    if (!isValidOtp(code)) {
      setError(fi.login.invalidCode);
      return;
    }
    setBusy(true);
    setError(null);
    try {
      const { error: verifyError } = await getSupabase().auth.verifyOtp({
        phone,
        token: code,
        type: 'sms',
      });
      if (verifyError) {
        setError(fi.login.wrongCode);
        return;
      }
      // A full page load on purpose: the server must see the new session cookies and no
      // client state from before the sign-in may survive. The proxy redirects "/" onwards.
      // eslint-disable-next-line @next/next/no-location-assign-relative-destination
      window.location.assign('/');
    } catch {
      setError(fi.networkError);
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="mt-5">
      {step === 'phone' ? (
        <form onSubmit={requestCode} noValidate>
          <label className="block text-sm font-medium text-slate-900">
            {fi.login.phoneLabel}
            <input
              type="tel"
              name="phone"
              autoComplete="tel"
              inputMode="tel"
              required
              value={phoneInput}
              onChange={(e) => setPhoneInput(e.target.value)}
              aria-describedby="phone-hint"
              aria-invalid={error !== null}
              className={inputClass}
            />
          </label>
          <p id="phone-hint" className="mt-1 text-xs text-slate-600">
            {fi.login.phoneHint}
          </p>
          <button type="submit" disabled={busy} className={`${buttonClass} mt-4`}>
            {busy ? fi.login.sending : fi.login.sendCode}
          </button>
        </form>
      ) : (
        <form onSubmit={verify} noValidate>
          <p className="text-sm text-slate-700">{fi.login.codeSentTo(phone)}</p>
          <label className="mt-3 block text-sm font-medium text-slate-900">
            {fi.login.codeLabel}
            <input
              type="text"
              name="code"
              autoComplete="one-time-code"
              inputMode="numeric"
              pattern="[0-9]*"
              maxLength={6}
              required
              autoFocus
              value={code}
              onChange={(e) => setCode(e.target.value.replace(/\D/g, ''))}
              aria-describedby="code-hint"
              aria-invalid={error !== null}
              className={`${inputClass} font-mono tracking-widest`}
            />
          </label>
          <p id="code-hint" className="mt-1 text-xs text-slate-600">
            {fi.login.codeHint}
          </p>
          <button type="submit" disabled={busy} className={`${buttonClass} mt-4`}>
            {busy ? fi.login.verifying : fi.login.verify}
          </button>
          <button
            type="button"
            onClick={() => {
              setStep('phone');
              setCode('');
              setError(null);
            }}
            className="mt-3 w-full rounded-md px-4 py-2 text-sm font-medium text-indigo-800 hover:bg-indigo-50"
          >
            {fi.login.changeNumber}
          </button>
        </form>
      )}

      {error && (
        <p role="alert" className="mt-4 rounded-md bg-red-50 p-3 text-sm text-red-900">
          {error}
        </p>
      )}
    </div>
  );
}
