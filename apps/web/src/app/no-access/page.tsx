import type { Metadata } from 'next';
import { SignOutButton } from '@/components/SignOutButton';
import { fi } from '@/lib/fi';

export const metadata: Metadata = { title: fi.noAccess.title };

export default function NoAccessPage() {
  return (
    <main className="flex flex-1 items-center justify-center p-6">
      <div className="w-full max-w-md rounded-xl border border-slate-200 bg-white p-6 text-center shadow-sm">
        <h1 className="text-xl font-semibold text-slate-950">{fi.noAccess.title}</h1>
        <p className="mt-2 text-sm text-slate-800">{fi.noAccess.body}</p>
        <div className="mt-5 flex justify-center">
          <SignOutButton />
        </div>
      </div>
    </main>
  );
}
