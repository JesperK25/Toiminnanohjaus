'use client';

import { useRouter } from 'next/navigation';
import { useRef, useState } from 'react';
import type { FormEvent } from 'react';
import {
  ATTACHMENT_BUCKET,
  ATTACHMENT_MAX_BYTES,
  ATTACHMENT_MIME_TYPES,
  attachmentUrl,
  formatFileSize,
} from '@kotiohjaus/shared';
import type { AttachmentUrl } from '@kotiohjaus/shared';
import { useToast } from '@/components/ui/Toaster';
import { env } from '@/lib/env';
import { fi } from '@/lib/fi';
import { getSupabase } from '@/lib/supabase/client';

export interface AttachmentView {
  id: string;
  title: string;
  fileName: string;
  size: number;
  uploadedBy: string;
  /** Already formatted for display. */
  createdAt: string;
}

const field =
  'mt-1 w-full rounded-md border border-slate-300 px-3 py-2 text-sm text-slate-900 focus-visible:outline-2 focus-visible:outline-indigo-600';

/**
 * Liitetiedostot on the supervisor's side.
 * Upload: the file goes to <client_id>/<new id> in the private bucket (a storage policy
 * lets only supervisors of the client's organisation insert there), then
 * add_client_attachment registers it; the database reads the type and size from storage.
 * Open: the attachment-url function checks access, logs the opening and returns a
 * signed link that works for 60 seconds.
 */
export function ClientAttachments({
  clientId,
  attachments,
}: {
  clientId: string;
  attachments: AttachmentView[];
}) {
  const router = useRouter();
  const { toast } = useToast();
  const fileInput = useRef<HTMLInputElement>(null);
  const [title, setTitle] = useState('');
  const [file, setFile] = useState<File | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [opening, setOpening] = useState<string | null>(null);

  async function upload(event: FormEvent) {
    event.preventDefault();
    if (!file || title.trim() === '') {
      setError(fi.records.fileMissing);
      return;
    }
    if (!(ATTACHMENT_MIME_TYPES as readonly string[]).includes(file.type)) {
      setError(fi.records.fileWrongType);
      return;
    }
    if (file.size > ATTACHMENT_MAX_BYTES) {
      setError(fi.records.fileTooBig);
      return;
    }
    setError(null);
    setBusy(true);
    try {
      const supabase = getSupabase();
      const id = crypto.randomUUID();
      const stored = await supabase.storage
        .from(ATTACHMENT_BUCKET)
        .upload(`${clientId}/${id}`, file, { contentType: file.type });
      if (stored.error) {
        toast(fi.genericError, 'error');
        return;
      }
      const { error: rpcError } = await supabase.rpc('add_client_attachment', {
        p_attachment_id: id,
        p_client_id: clientId,
        p_title: title,
        p_file_name: file.name,
      });
      if (rpcError) {
        toast(fi.genericError, 'error');
        return;
      }
      setTitle('');
      setFile(null);
      if (fileInput.current) fileInput.current.value = '';
      toast(fi.records.uploaded, 'success');
      router.refresh();
    } finally {
      setBusy(false);
    }
  }

  async function open(attachmentId: string) {
    // Open the tab now, inside the click: a window opened after an await is blocked.
    const tab = window.open('about:blank', '_blank');
    setOpening(attachmentId);
    try {
      const { data, error: invokeError } = await getSupabase().functions.invoke<AttachmentUrl>(
        'attachment-url',
        { body: { attachment_id: attachmentId } },
      );
      if (invokeError || !data) {
        tab?.close();
        toast(fi.genericError, 'error');
        return;
      }
      const url = attachmentUrl(env.supabaseUrl, data.path);
      if (tab) {
        tab.opener = null;
        tab.location.href = url;
      } else {
        window.location.href = url;
      }
      // The opening was logged; show it in the access log.
      router.refresh();
    } finally {
      setOpening(null);
    }
  }

  async function archive(attachmentId: string) {
    if (!window.confirm(fi.records.archiveConfirm)) return;
    const { error: rpcError } = await getSupabase().rpc('archive_client_attachment', {
      p_attachment_id: attachmentId,
    });
    if (rpcError) {
      toast(fi.genericError, 'error');
      return;
    }
    toast(fi.records.archived, 'success');
    router.refresh();
  }

  return (
    <div className="mt-4 space-y-6">
      {attachments.length === 0 ? (
        <p className="text-sm text-slate-700">{fi.records.attachmentsNone}</p>
      ) : (
        <ul className="divide-y divide-slate-100 text-sm">
          {attachments.map((a) => (
            <li key={a.id} className="flex flex-wrap items-center justify-between gap-3 py-3">
              <div className="min-w-0 flex-1">
                <p className="font-semibold text-slate-950">{a.title}</p>
                <p className="text-slate-800">
                  {a.fileName} · {formatFileSize(a.size)}
                </p>
                <p className="text-xs text-slate-600">
                  {fi.records.uploadedBy(a.uploadedBy, a.createdAt)}
                </p>
              </div>
              <div className="flex gap-2">
                <button
                  type="button"
                  onClick={() => void open(a.id)}
                  disabled={opening !== null}
                  className="rounded-md bg-indigo-700 px-3 py-1.5 text-xs font-semibold text-white hover:bg-indigo-800 disabled:opacity-50"
                >
                  {opening === a.id ? fi.records.opening : fi.records.open}
                </button>
                <button
                  type="button"
                  onClick={() => void archive(a.id)}
                  className="rounded-md border border-slate-300 bg-white px-3 py-1.5 text-xs font-medium text-slate-900 hover:bg-slate-50"
                >
                  {fi.records.archive}
                </button>
              </div>
            </li>
          ))}
        </ul>
      )}

      <form
        onSubmit={upload}
        className="space-y-3 rounded-md border border-slate-200 p-4"
        noValidate
        aria-labelledby="new-attachment"
      >
        <h3 id="new-attachment" className="text-base font-semibold text-slate-950">
          {fi.records.upload}
        </h3>
        <label className="block text-sm font-medium text-slate-900">
          {fi.records.attachmentTitle}
          <input
            value={title}
            maxLength={120}
            onChange={(e) => setTitle(e.target.value)}
            className={field}
          />
        </label>
        <label className="block text-sm font-medium text-slate-900">
          {fi.records.attachmentFile}
          <input
            ref={fileInput}
            type="file"
            accept={ATTACHMENT_MIME_TYPES.join(',')}
            onChange={(e) => setFile(e.target.files?.[0] ?? null)}
            className="mt-1 block w-full text-sm text-slate-900 file:mr-3 file:rounded-md file:border-0 file:bg-slate-100 file:px-3 file:py-2 file:text-sm file:font-medium file:text-slate-900 hover:file:bg-slate-200"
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
          {busy ? fi.records.uploading : fi.records.upload}
        </button>
      </form>
    </div>
  );
}
