import type { Metadata } from 'next';
import { LoginForm } from '@/components/LoginForm';
import { fi } from '@/lib/fi';

export const metadata: Metadata = { title: fi.login.title };

export default function LoginPage() {
  return (
    <main className="flex flex-1 items-center justify-center p-6">
      <div className="w-full max-w-sm rounded-xl border border-slate-200 bg-white p-6 shadow-sm">
        <p className="text-sm font-semibold tracking-wide text-indigo-800">{fi.appName}</p>
        <h1 className="mt-1 text-2xl font-semibold text-slate-950">{fi.login.title}</h1>
        <p className="mt-2 text-sm text-slate-700">{fi.login.intro}</p>
        <LoginForm />
        <p className="mt-6 rounded-md bg-amber-50 p-3 text-xs text-amber-950">
          {fi.demoBanner} {fi.login.demoHint}
        </p>
      </div>
    </main>
  );
}
