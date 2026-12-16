import Link from 'next/link';
import type { ReactNode } from 'react';
import { fi } from '@/lib/fi';

export type ClientTab = keyof typeof fi.records.tab;

const TABS: { key: ClientTab; path: string }[] = [
  { key: 'basics', path: '' },
  { key: 'carePlan', path: '/care-plan' },
  { key: 'medications', path: '/medications' },
  { key: 'risks', path: '/risks' },
  { key: 'attachments', path: '/attachments' },
];

/** Header and tabs shared by the client's pages. Each tab is its own logged page. */
export function ClientRecordLayout({
  client,
  active,
  children,
}: {
  client: { id: string; fullName: string; address: string };
  active: ClientTab;
  children: ReactNode;
}) {
  return (
    <div className="mx-auto w-full max-w-4xl space-y-6 p-6">
      <div>
        <Link
          href="/clients"
          prefetch={false}
          className="text-sm font-medium text-indigo-800 hover:underline"
        >
          ← {fi.clients.title}
        </Link>
        <h1 className="mt-2 text-2xl font-semibold text-slate-950">{client.fullName}</h1>
        <p className="text-sm text-slate-800">{client.address}</p>
      </div>

      <nav aria-label={fi.records.tabs} className="-mx-1 overflow-x-auto">
        <ul className="flex min-w-max gap-1 border-b border-slate-200 px-1">
          {TABS.map((tab) => {
            const current = tab.key === active;
            return (
              <li key={tab.key}>
                <Link
                  href={`/clients/${client.id}${tab.path}`}
                  // Every tab writes an access-log row, so never fetch one before a click.
                  prefetch={false}
                  aria-current={current ? 'page' : undefined}
                  className={
                    current
                      ? '-mb-px block border-b-2 border-indigo-700 px-3 py-2 text-sm font-semibold text-indigo-900'
                      : '-mb-px block border-b-2 border-transparent px-3 py-2 text-sm font-medium text-slate-700 hover:border-slate-300 hover:text-slate-950'
                  }
                >
                  {fi.records.tab[tab.key]}
                </Link>
              </li>
            );
          })}
        </ul>
      </nav>

      {children}
    </div>
  );
}

/** A white card with a heading, used by every tab. */
export function RecordSection({
  title,
  intro,
  children,
}: {
  title: string;
  intro?: string;
  children: ReactNode;
}) {
  return (
    <section className="rounded-lg border border-slate-200 bg-white p-5">
      <h2 className="text-lg font-semibold text-slate-950">{title}</h2>
      {intro && <p className="mt-1 text-sm text-slate-700">{intro}</p>}
      {children}
    </section>
  );
}
