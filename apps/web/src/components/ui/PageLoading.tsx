import { fi } from '@/lib/fi';

/** Placeholder shown while a signed-in page reads the session and loads its data. */
export function PageLoading() {
  return (
    <p role="status" className="p-6 text-sm text-slate-700">
      {fi.loading}
    </p>
  );
}
