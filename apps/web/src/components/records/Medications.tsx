'use client';

import { useRouter } from 'next/navigation';
import { useState } from 'react';
import type { FormEvent } from 'react';
import {
  ErrorCode,
  MEDICATION_TIMES,
  MEDICATION_TIME_LABEL,
  errorCodeOf,
  formatDateFi,
  medicationTimesLabel,
} from '@kotiohjaus/shared';
import type { Medication, MedicationTime } from '@kotiohjaus/shared';
import { useToast } from '@/components/ui/Toaster';
import { fi } from '@/lib/fi';
import { getSupabase } from '@/lib/supabase/client';

const field =
  'mt-1 w-full rounded-md border border-slate-300 px-3 py-2 text-sm text-slate-900 focus-visible:outline-2 focus-visible:outline-indigo-600';

const EMPTY = {
  name: '',
  strength: '',
  dose: '',
  purpose: '',
  instructions: '',
  startedOn: '',
};

/**
 * The current medication list with Lopeta, and a form for a new medication.
 * A dose is never edited: end the old row (end_medication) and add a new one.
 */
export function Medications({ clientId, list }: { clientId: string; list: Medication[] }) {
  const router = useRouter();
  const { toast } = useToast();
  const [form, setForm] = useState(EMPTY);
  const [times, setTimes] = useState<MedicationTime[]>([]);
  const [asNeeded, setAsNeeded] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  function set(key: keyof typeof EMPTY, value: string) {
    setForm((prev) => ({ ...prev, [key]: value }));
  }

  function toggleTime(time: MedicationTime) {
    setTimes((prev) => (prev.includes(time) ? prev.filter((t) => t !== time) : [...prev, time]));
  }

  async function add(event: FormEvent) {
    event.preventDefault();
    if (form.name.trim() === '' || form.dose.trim() === '') {
      setError(fi.records.invalid);
      return;
    }
    if (times.length === 0 && !asNeeded) {
      setError(fi.records.medTimesMissing);
      return;
    }
    setError(null);
    setBusy(true);
    try {
      const { error: rpcError } = await getSupabase().rpc('add_medication', {
        p_client_id: clientId,
        p_name: form.name,
        p_dose: form.dose,
        p_times: times,
        p_as_needed: asNeeded,
        p_strength: form.strength,
        p_purpose: form.purpose,
        p_instructions: form.instructions,
        ...(form.startedOn ? { p_started_on: form.startedOn } : {}),
      });
      if (rpcError) {
        if (errorCodeOf(rpcError) === ErrorCode.Invalid) setError(fi.records.invalid);
        else toast(fi.genericError, 'error');
        return;
      }
      setForm(EMPTY);
      setTimes([]);
      setAsNeeded(false);
      toast(fi.records.medAdded, 'success');
      router.refresh();
    } finally {
      setBusy(false);
    }
  }

  async function end(medication: Medication) {
    const reason = window.prompt(`${medication.name}: ${fi.records.medEndReason}`)?.trim();
    if (!reason) return;
    const { error: rpcError } = await getSupabase().rpc('end_medication', {
      p_medication_id: medication.id,
      p_reason: reason,
    });
    if (rpcError) {
      toast(fi.genericError, 'error');
      return;
    }
    toast(fi.records.medEnded, 'success');
    router.refresh();
  }

  return (
    <div className="mt-4 space-y-6">
      {list.length === 0 ? (
        <p className="text-sm text-slate-700">{fi.records.medicationsNone}</p>
      ) : (
        <ul className="divide-y divide-slate-100 text-sm">
          {list.map((m) => (
            <li key={m.id} className="flex flex-wrap items-start justify-between gap-3 py-3">
              <div className="min-w-0 flex-1">
                <p className="font-semibold text-slate-950">
                  {m.name}
                  {m.strength && <span className="font-normal text-slate-800"> {m.strength}</span>}
                </p>
                <p className="text-slate-900">
                  {m.dose} · <span className="font-medium">{medicationTimesLabel(m)}</span>
                </p>
                {m.purpose && <p className="text-slate-800">{m.purpose}</p>}
                {m.instructions && (
                  <p className="mt-1 rounded bg-amber-50 px-2 py-1 text-amber-950">
                    {m.instructions}
                  </p>
                )}
                <p className="mt-1 text-xs text-slate-600">
                  {fi.records.medStarted(formatDateFi(m.started_on), m.created_by_name)}
                </p>
              </div>
              <button
                type="button"
                onClick={() => void end(m)}
                className="rounded border border-slate-300 bg-white px-2.5 py-1 text-xs font-medium text-slate-900 hover:bg-slate-50"
              >
                {fi.records.medEnd}
              </button>
            </li>
          ))}
        </ul>
      )}

      <form
        onSubmit={add}
        className="space-y-3 rounded-md border border-slate-200 p-4"
        noValidate
        aria-labelledby="new-medication"
      >
        <h3 id="new-medication" className="text-base font-semibold text-slate-950">
          {fi.records.medNew}
        </h3>
        <div className="grid gap-3 sm:grid-cols-3">
          <label className="block text-sm font-medium text-slate-900 sm:col-span-2">
            {fi.records.medName}
            <input
              value={form.name}
              maxLength={120}
              onChange={(e) => set('name', e.target.value)}
              className={field}
            />
          </label>
          <label className="block text-sm font-medium text-slate-900">
            {fi.records.medStrength}
            <input
              value={form.strength}
              maxLength={60}
              onChange={(e) => set('strength', e.target.value)}
              className={field}
            />
          </label>
        </div>
        <label className="block text-sm font-medium text-slate-900">
          {fi.records.medDose}
          <input
            value={form.dose}
            maxLength={200}
            onChange={(e) => set('dose', e.target.value)}
            className={field}
          />
        </label>
        <fieldset>
          <legend className="text-sm font-medium text-slate-900">{fi.records.medTimes}</legend>
          <div className="mt-1 flex flex-wrap gap-x-4 gap-y-2 text-sm text-slate-900">
            {MEDICATION_TIMES.map((time) => (
              <label key={time} className="flex items-center gap-1.5">
                <input
                  type="checkbox"
                  checked={times.includes(time)}
                  onChange={() => toggleTime(time)}
                />
                {MEDICATION_TIME_LABEL[time]}
              </label>
            ))}
            <label className="flex items-center gap-1.5">
              <input
                type="checkbox"
                checked={asNeeded}
                onChange={(e) => setAsNeeded(e.target.checked)}
              />
              {fi.records.medAsNeeded}
            </label>
          </div>
        </fieldset>
        <div className="grid gap-3 sm:grid-cols-2">
          <label className="block text-sm font-medium text-slate-900">
            {fi.records.medPurpose}
            <input
              value={form.purpose}
              maxLength={200}
              onChange={(e) => set('purpose', e.target.value)}
              className={field}
            />
          </label>
          <label className="block text-sm font-medium text-slate-900">
            {fi.records.medStartedOn}
            <input
              type="date"
              value={form.startedOn}
              onChange={(e) => set('startedOn', e.target.value)}
              className={field}
            />
          </label>
        </div>
        <label className="block text-sm font-medium text-slate-900">
          {fi.records.medInstructions}
          <textarea
            rows={2}
            value={form.instructions}
            maxLength={500}
            onChange={(e) => set('instructions', e.target.value)}
            className={field}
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
          {busy ? fi.records.saving : fi.records.medAdd}
        </button>
      </form>
    </div>
  );
}
