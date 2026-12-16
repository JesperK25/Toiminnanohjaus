'use client';

import { useRouter } from 'next/navigation';
import { useState } from 'react';
import type { FormEvent } from 'react';
import { useToast } from '@/components/ui/Toaster';
import { fi } from '@/lib/fi';
import { getSupabase } from '@/lib/supabase/client';

const MAX_LENGTH = 500;

export interface NoteView {
  id: string;
  body: string;
  authorName: string;
  /** Already formatted for display. */
  createdAt: string;
}

/**
 * Muistilaput on the supervisor's client page. Notes are added with add_client_note and
 * archived with archive_client_note; both are database functions that check the role.
 * A note is never edited, so there is no edit button.
 */
export function ClientNotes({ clientId, notes }: { clientId: string; notes: NoteView[] }) {
  const router = useRouter();
  const { toast } = useToast();
  const [body, setBody] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  async function add(event: FormEvent) {
    event.preventDefault();
    const text = body.trim();
    if (text === '') {
      setError(fi.clients.noteEmpty);
      return;
    }
    if (text.length > MAX_LENGTH) {
      setError(fi.clients.noteTooLong);
      return;
    }
    setError(null);
    setBusy(true);
    try {
      const { error: rpcError } = await getSupabase().rpc('add_client_note', {
        p_client_id: clientId,
        p_body: text,
      });
      if (rpcError) {
        toast(fi.genericError, 'error');
        return;
      }
      setBody('');
      toast(fi.clients.noteAdded, 'success');
      router.refresh();
    } finally {
      setBusy(false);
    }
  }

  async function archive(noteId: string) {
    if (!window.confirm(fi.clients.noteArchiveConfirm)) return;
    const { error: rpcError } = await getSupabase().rpc('archive_client_note', {
      p_note_id: noteId,
    });
    if (rpcError) {
      toast(fi.genericError, 'error');
      return;
    }
    toast(fi.clients.noteArchived, 'success');
    router.refresh();
  }

  return (
    <div className="mt-3 space-y-4">
      {notes.length === 0 ? (
        <p className="text-sm text-slate-700">{fi.clients.noNotes}</p>
      ) : (
        <ul className="grid gap-3 sm:grid-cols-2">
          {notes.map((note) => (
            <li key={note.id} className="flex flex-col gap-2 rounded-md bg-orange-100 p-3 text-sm">
              <p className="whitespace-pre-wrap text-orange-950">{note.body}</p>
              <div className="mt-auto flex items-end justify-between gap-2">
                <span className="text-xs text-orange-900">
                  {note.authorName} · {note.createdAt}
                </span>
                <button
                  type="button"
                  onClick={() => void archive(note.id)}
                  className="rounded border border-orange-300 bg-white px-2 py-1 text-xs font-medium text-orange-950 hover:bg-orange-50"
                >
                  {fi.clients.noteArchive}
                </button>
              </div>
            </li>
          ))}
        </ul>
      )}

      <form onSubmit={add} className="space-y-2" noValidate>
        <label className="block text-sm font-medium text-slate-900">
          {fi.clients.notePlaceholder}
          <textarea
            rows={2}
            value={body}
            maxLength={MAX_LENGTH}
            onChange={(e) => setBody(e.target.value)}
            aria-invalid={error !== null}
            className="mt-1 w-full rounded-md border border-slate-300 px-3 py-2 text-sm text-slate-900 focus-visible:outline-2 focus-visible:outline-indigo-600"
          />
        </label>
        {error && (
          <p role="alert" className="rounded-md bg-red-50 p-2 text-sm text-red-900">
            {error}
          </p>
        )}
        <button
          type="submit"
          disabled={busy}
          className="rounded-md bg-indigo-700 px-4 py-2 text-sm font-semibold text-white hover:bg-indigo-800 disabled:opacity-50"
        >
          {fi.clients.noteAdd}
        </button>
      </form>
    </div>
  );
}
