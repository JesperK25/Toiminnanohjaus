'use client';

import { useRouter } from 'next/navigation';
import { useState } from 'react';
import type { FormEvent } from 'react';
import {
  CARE_PLAN_AREAS,
  CARE_PLAN_AREA_LABEL,
  CARE_PLAN_GOALS_MAX_LENGTH,
  CARE_PLAN_TEXT_MAX_LENGTH,
  ErrorCode,
  errorCodeOf,
} from '@kotiohjaus/shared';
import type { CarePlan, CarePlanArea } from '@kotiohjaus/shared';
import { useToast } from '@/components/ui/Toaster';
import { fi } from '@/lib/fi';
import { getSupabase } from '@/lib/supabase/client';

type Sections = Record<CarePlanArea, { need: string; actions: string }>;

function sectionsOf(plan: CarePlan | null): Sections {
  const result = Object.fromEntries(
    CARE_PLAN_AREAS.map((area) => [area, { need: '', actions: '' }]),
  ) as Sections;
  for (const s of plan?.sections ?? []) result[s.area] = { need: s.need, actions: s.actions };
  return result;
}

const field =
  'mt-1 w-full rounded-md border border-slate-300 px-3 py-2 text-sm text-slate-900 focus-visible:outline-2 focus-visible:outline-indigo-600';

/**
 * Starts from the current version and saves a NEW version with save_care_plan.
 * Areas left empty are dropped by the database.
 */
export function CarePlanForm({
  clientId,
  current,
}: {
  clientId: string;
  current: CarePlan | null;
}) {
  const router = useRouter();
  const { toast } = useToast();
  const [goals, setGoals] = useState(current?.goals ?? '');
  const [reviewDate, setReviewDate] = useState(current?.review_date ?? '');
  const [sections, setSections] = useState<Sections>(() => sectionsOf(current));
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  function update(area: CarePlanArea, key: 'need' | 'actions', value: string) {
    setSections((prev) => ({ ...prev, [area]: { ...prev[area], [key]: value } }));
  }

  async function save(event: FormEvent) {
    event.preventDefault();
    if (goals.trim() === '') {
      setError(fi.records.invalid);
      return;
    }
    setError(null);
    setBusy(true);
    try {
      const { data, error: rpcError } = await getSupabase().rpc('save_care_plan', {
        p_client_id: clientId,
        p_goals: goals,
        p_sections: CARE_PLAN_AREAS.map((area) => ({ area, ...sections[area] })),
        ...(reviewDate ? { p_review_date: reviewDate } : {}),
      });
      if (rpcError) {
        if (errorCodeOf(rpcError) === ErrorCode.Invalid) setError(fi.records.invalid);
        else toast(fi.genericError, 'error');
        return;
      }
      toast(fi.records.carePlanSaved((data as { version: number }).version), 'success');
      router.refresh();
    } finally {
      setBusy(false);
    }
  }

  return (
    <form onSubmit={save} className="mt-4 space-y-5" noValidate>
      <label className="block text-sm font-medium text-slate-900">
        {fi.records.goals}
        <textarea
          rows={3}
          value={goals}
          maxLength={CARE_PLAN_GOALS_MAX_LENGTH}
          onChange={(e) => setGoals(e.target.value)}
          required
          className={field}
        />
      </label>

      {CARE_PLAN_AREAS.map((area) => (
        <fieldset key={area} className="rounded-md border border-slate-200 p-3">
          <legend className="px-1 text-sm font-semibold text-slate-950">
            {CARE_PLAN_AREA_LABEL[area]}
          </legend>
          <div className="grid gap-3 sm:grid-cols-2">
            <label className="block text-sm text-slate-900">
              {fi.records.need}
              <textarea
                rows={2}
                value={sections[area].need}
                maxLength={CARE_PLAN_TEXT_MAX_LENGTH}
                onChange={(e) => update(area, 'need', e.target.value)}
                className={field}
              />
            </label>
            <label className="block text-sm text-slate-900">
              {fi.records.actions}
              <textarea
                rows={2}
                value={sections[area].actions}
                maxLength={CARE_PLAN_TEXT_MAX_LENGTH}
                onChange={(e) => update(area, 'actions', e.target.value)}
                className={field}
              />
            </label>
          </div>
        </fieldset>
      ))}

      <label className="block max-w-xs text-sm font-medium text-slate-900">
        {fi.records.reviewDate}
        <input
          type="date"
          value={reviewDate}
          onChange={(e) => setReviewDate(e.target.value)}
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
        {busy ? fi.records.saving : fi.records.saveCarePlan}
      </button>
    </form>
  );
}
