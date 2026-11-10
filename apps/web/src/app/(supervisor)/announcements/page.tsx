import type { Metadata } from 'next';
import { Suspense } from 'react';
import { formatDateTimeFi } from '@kotiohjaus/shared';
import { AnnouncementForm } from '@/components/AnnouncementForm';
import { PageLoading } from '@/components/ui/PageLoading';
import { fi } from '@/lib/fi';
import { createSupabaseServer, requireSupervisor } from '@/lib/supabase/server';

export const metadata: Metadata = { title: fi.announcements.title };

export default function AnnouncementsPage() {
  return (
    <Suspense fallback={<PageLoading />}>
      <Announcements />
    </Suspense>
  );
}

async function Announcements() {
  const supabase = await createSupabaseServer();
  const me = await requireSupervisor(supabase);

  const [{ data: announcements }, { data: teams }, { data: staff }] = await Promise.all([
    supabase
      .from('announcements')
      .select('id, team_id, created_by, body, created_at')
      .order('created_at', { ascending: false })
      .limit(50),
    supabase.from('teams').select('id, name').order('name'),
    supabase.from('staff').select('user_id, full_name'),
  ]);
  const teamName = new Map((teams ?? []).map((t) => [t.id, t.name]));
  const staffName = new Map((staff ?? []).map((s) => [s.user_id, s.full_name]));

  return (
    <div className="mx-auto w-full max-w-3xl space-y-6 p-6">
      <h1 className="text-2xl font-semibold text-slate-950">{fi.announcements.title}</h1>

      <section className="rounded-lg border border-slate-200 bg-white p-5">
        <h2 className="text-lg font-semibold text-slate-950">{fi.announcements.newTitle}</h2>
        <AnnouncementForm teams={teams ?? []} defaultTeamId={me.teamId} />
      </section>

      {(announcements ?? []).length === 0 ? (
        <p className="text-sm text-slate-700">{fi.announcements.none}</p>
      ) : (
        <ul className="space-y-3">
          {(announcements ?? []).map((a) => (
            <li key={a.id} className="rounded-lg border border-slate-200 bg-white p-4">
              <p className="text-xs text-slate-600">
                {staffName.get(a.created_by) ?? '—'} · {formatDateTimeFi(a.created_at)} ·{' '}
                {a.team_id ? (teamName.get(a.team_id) ?? '') : fi.announcements.wholeOrg}
              </p>
              <p className="mt-1 whitespace-pre-wrap text-sm text-slate-900">{a.body}</p>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
