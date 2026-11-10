'use client';

import { useState } from 'react';
import type { FormEvent } from 'react';
import { useToast } from '@/components/ui/Toaster';
import { fi } from '@/lib/fi';
import { getSupabase } from '@/lib/supabase/client';

interface Details {
  phone: string;
  accessInstructions: string;
  importantNotes: string;
}

const inputClass =
  'mt-1 w-full rounded-md border border-slate-300 px-3 py-2 text-sm text-slate-900 ' +
  'focus-visible:outline-2 focus-visible:outline-indigo-600';

/** Edits the sensitive client fields through the upsert_client_details RPC. */
export function ClientDetailsForm({ clientId, initial }: { clientId: string; initial: Details }) {
  const { toast } = useToast();
  const [values, setValues] = useState(initial);
  const [busy, setBusy] = useState(false);

  async function save(event: FormEvent) {
    event.preventDefault();
    setBusy(true);
    try {
      const { error } = await getSupabase().rpc('upsert_client_details', {
        p_client_id: clientId,
        p_phone: values.phone,
        p_access_instructions: values.accessInstructions,
        p_important_notes: values.importantNotes,
      });
      toast(error ? fi.genericError : fi.clients.detailsSaved, error ? 'error' : 'success');
    } finally {
      setBusy(false);
    }
  }

  return (
    <form onSubmit={save} className="mt-3 space-y-4">
      <label className="block text-sm font-medium text-slate-900">
        {fi.clients.phone}
        <input
          type="tel"
          value={values.phone}
          onChange={(e) => setValues({ ...values, phone: e.target.value })}
          className={inputClass}
        />
      </label>
      <label className="block text-sm font-medium text-slate-900">
        {fi.clients.accessInstructions}
        <textarea
          rows={2}
          value={values.accessInstructions}
          onChange={(e) => setValues({ ...values, accessInstructions: e.target.value })}
          className={inputClass}
        />
      </label>
      <label className="block text-sm font-medium text-slate-900">
        {fi.clients.importantNotes}
        <textarea
          rows={3}
          value={values.importantNotes}
          onChange={(e) => setValues({ ...values, importantNotes: e.target.value })}
          className={inputClass}
        />
      </label>
      <button
        type="submit"
        disabled={busy}
        className="rounded-md bg-indigo-700 px-4 py-2 text-sm font-semibold text-white hover:bg-indigo-800 disabled:opacity-50"
      >
        {busy ? fi.saving : fi.save}
      </button>
    </form>
  );
}
