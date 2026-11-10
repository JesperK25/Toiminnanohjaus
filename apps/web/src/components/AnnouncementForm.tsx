'use client';

import { useRouter } from 'next/navigation';
import { useState } from 'react';
import type { FormEvent } from 'react';
import { ANNOUNCEMENT_MAX_LENGTH, validateAnnouncementBody } from '@kotiohjaus/shared';
import { useToast } from '@/components/ui/Toaster';
import { fi } from '@/lib/fi';
import { getSupabase } from '@/lib/supabase/client';

interface AnnouncementFormProps {
  teams: { id: string; name: string }[];
  defaultTeamId: string | null;
}

const WHOLE_ORG = 'all';

/** Sends an announcement through the send-announcement Edge Function. */
export function AnnouncementForm({ teams, defaultTeamId }: AnnouncementFormProps) {
  const router = useRouter();
  const { toast } = useToast();
  const [body, setBody] = useState('');
  const [teamId, setTeamId] = useState(defaultTeamId ?? WHOLE_ORG);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  async function send(event: FormEvent) {
    event.preventDefault();
    const problem = validateAnnouncementBody(body);
    if (problem) {
      setError(problem === 'empty' ? fi.announcements.empty : fi.announcements.tooLong);
      return;
    }
    setError(null);
    setBusy(true);
    try {
      const { data, error: invokeError } = await getSupabase().functions.invoke<{
        recipients: number;
      }>('send-announcement', {
        body: { team_id: teamId === WHOLE_ORG ? null : teamId, body: body.trim() },
      });
      if (invokeError || !data) {
        toast(fi.genericError, 'error');
        return;
      }
      toast(fi.announcements.sent(data.recipients), 'success');
      setBody('');
      router.refresh();
    } finally {
      setBusy(false);
    }
  }

  return (
    <form onSubmit={send} className="mt-3 space-y-4" noValidate>
      <label className="block text-sm font-medium text-slate-900">
        {fi.announcements.recipients}
        <select
          value={teamId}
          onChange={(e) => setTeamId(e.target.value)}
          className="mt-1 w-full rounded-md border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900"
        >
          <option value={WHOLE_ORG}>{fi.announcements.wholeOrg}</option>
          {teams.map((t) => (
            <option key={t.id} value={t.id}>
              {t.name}
            </option>
          ))}
        </select>
      </label>
      <label className="block text-sm font-medium text-slate-900">
        {fi.announcements.body}
        <textarea
          rows={4}
          value={body}
          maxLength={ANNOUNCEMENT_MAX_LENGTH}
          onChange={(e) => setBody(e.target.value)}
          aria-invalid={error !== null}
          aria-describedby="announcement-note"
          className="mt-1 w-full rounded-md border border-slate-300 px-3 py-2 text-sm text-slate-900 focus-visible:outline-2 focus-visible:outline-indigo-600"
        />
      </label>
      <p id="announcement-note" className="text-xs text-slate-600">
        {fi.announcements.pushNote}
      </p>
      {error && (
        <p role="alert" className="rounded-md bg-red-50 p-3 text-sm text-red-900">
          {error}
        </p>
      )}
      <button
        type="submit"
        disabled={busy}
        className="rounded-md bg-indigo-700 px-4 py-2 text-sm font-semibold text-white hover:bg-indigo-800 disabled:opacity-50"
      >
        {busy ? fi.announcements.sending : fi.announcements.send}
      </button>
    </form>
  );
}
