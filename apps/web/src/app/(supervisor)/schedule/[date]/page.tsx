import type { Metadata } from 'next';
import { notFound } from 'next/navigation';
import { Suspense } from 'react';
import { helsinkiDate, isValidDateString } from '@kotiohjaus/shared';
import { ScheduleBoard } from '@/components/board/ScheduleBoard';
import { PageLoading } from '@/components/ui/PageLoading';
import { loadBoard } from '@/lib/data/board';
import { fi } from '@/lib/fi';
import { createSupabaseServer, requireSupervisor } from '@/lib/supabase/server';

export const metadata: Metadata = { title: fi.board.title };

interface SchedulePageProps {
  params: Promise<{ date: string }>;
  searchParams: Promise<{ team?: string | string[] }>;
}

export default function SchedulePage(props: SchedulePageProps) {
  return (
    <Suspense fallback={<PageLoading />}>
      <Schedule {...props} />
    </Suspense>
  );
}

/**
 * Server Component: checks the session and role, loads the day, and hands it to the
 * client board. The URL (date + team) is the source of truth for what is shown.
 */
async function Schedule({ params, searchParams }: SchedulePageProps) {
  const { date } = await params;
  const { team } = await searchParams;
  if (!isValidDateString(date)) notFound();

  const supabase = await createSupabaseServer();
  const me = await requireSupervisor(supabase);

  const requestedTeam = typeof team === 'string' ? team : null;
  const data = await loadBoard(supabase, {
    orgId: me.orgId,
    date,
    teamId: requestedTeam ?? me.teamId,
  });

  if (!data) {
    return <p className="p-6 text-sm text-slate-800">Organisaatiolla ei ole vielä tiimejä.</p>;
  }

  // The key resets the board's client state when the day or team changes.
  return (
    <ScheduleBoard key={`${data.date}:${data.team.id}`} initial={data} today={helsinkiDate()} />
  );
}
