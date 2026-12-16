'use client';

import { useRouter } from 'next/navigation';
import { useState } from 'react';
import type { FormEvent } from 'react';
import {
  ErrorCode,
  RISK_CATEGORIES,
  RISK_CATEGORY_LABEL,
  RISK_LEVELS,
  RISK_LEVEL_LABEL,
  RISK_MEASURES_MAX_LENGTH,
  errorCodeOf,
} from '@kotiohjaus/shared';
import type { RiskAssessment, RiskCategory, RiskLevel } from '@kotiohjaus/shared';
import { useToast } from '@/components/ui/Toaster';
import { fi } from '@/lib/fi';
import { getSupabase } from '@/lib/supabase/client';

type Rows = Record<RiskCategory, { level: RiskLevel | ''; measures: string }>;

function rowsOf(current: RiskAssessment | null): Rows {
  const rows = Object.fromEntries(
    RISK_CATEGORIES.map((c) => [c, { level: '', measures: '' }]),
  ) as Rows;
  for (const item of current?.items ?? []) {
    rows[item.category] = { level: item.level, measures: item.measures };
  }
  return rows;
}

const field =
  'w-full rounded-md border border-slate-300 px-3 py-2 text-sm text-slate-900 focus-visible:outline-2 focus-visible:outline-indigo-600';

/** Starts from the latest assessment and saves a NEW one with save_risk_assessment. */
export function RiskAssessmentForm({
  clientId,
  current,
}: {
  clientId: string;
  current: RiskAssessment | null;
}) {
  const router = useRouter();
  const { toast } = useToast();
  const [rows, setRows] = useState<Rows>(() => rowsOf(current));
  const [summary, setSummary] = useState(current?.summary ?? '');
  const [nextReview, setNextReview] = useState(current?.next_review ?? '');
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  function update(category: RiskCategory, patch: Partial<Rows[RiskCategory]>) {
    setRows((prev) => ({ ...prev, [category]: { ...prev[category], ...patch } }));
  }

  async function save(event: FormEvent) {
    event.preventDefault();
    const items = RISK_CATEGORIES.filter((c) => rows[c].level !== '').map((c) => ({
      category: c,
      level: rows[c].level,
      measures: rows[c].measures,
    }));
    if (items.length === 0) {
      setError(fi.records.risksEmpty);
      return;
    }
    if (items.some((i) => i.level !== 'low' && i.measures.trim() === '')) {
      setError(fi.records.measuresMissing);
      return;
    }
    setError(null);
    setBusy(true);
    try {
      const { data, error: rpcError } = await getSupabase().rpc('save_risk_assessment', {
        p_client_id: clientId,
        p_items: items,
        p_summary: summary,
        ...(nextReview ? { p_next_review: nextReview } : {}),
      });
      if (rpcError) {
        if (errorCodeOf(rpcError) === ErrorCode.Invalid) setError(fi.records.invalid);
        else toast(fi.genericError, 'error');
        return;
      }
      toast(fi.records.risksSaved((data as { version: number }).version), 'success');
      router.refresh();
    } finally {
      setBusy(false);
    }
  }

  return (
    <form onSubmit={save} className="mt-4 space-y-4" noValidate>
      <div className="overflow-x-auto">
        <table className="w-full min-w-[36rem] text-left text-sm">
          <thead>
            <tr className="border-b border-slate-200 text-slate-800">
              <th scope="col" className="py-2 pr-3 font-medium">
                {fi.records.tab.risks}
              </th>
              <th scope="col" className="w-40 py-2 pr-3 font-medium">
                {fi.records.level}
              </th>
              <th scope="col" className="py-2 font-medium">
                {fi.records.measures}
              </th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100">
            {RISK_CATEGORIES.map((category) => {
              const row = rows[category];
              const label = RISK_CATEGORY_LABEL[category];
              return (
                <tr key={category} className="align-top">
                  <th scope="row" className="py-2 pr-3 font-medium text-slate-950">
                    {label}
                  </th>
                  <td className="py-2 pr-3">
                    <select
                      aria-label={`${label}: ${fi.records.level}`}
                      value={row.level}
                      onChange={(e) =>
                        update(category, { level: e.target.value as RiskLevel | '' })
                      }
                      className={field}
                    >
                      <option value="">{fi.records.levelNone}</option>
                      {RISK_LEVELS.map((level) => (
                        <option key={level} value={level}>
                          {RISK_LEVEL_LABEL[level]}
                        </option>
                      ))}
                    </select>
                  </td>
                  <td className="py-2">
                    <textarea
                      aria-label={`${label}: ${fi.records.measures}`}
                      rows={2}
                      value={row.measures}
                      maxLength={RISK_MEASURES_MAX_LENGTH}
                      disabled={row.level === ''}
                      onChange={(e) => update(category, { measures: e.target.value })}
                      className={`${field} disabled:bg-slate-50`}
                    />
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>

      <label className="block text-sm font-medium text-slate-900">
        {fi.records.summary}
        <textarea
          rows={2}
          value={summary}
          maxLength={1000}
          onChange={(e) => setSummary(e.target.value)}
          className={`mt-1 ${field}`}
        />
      </label>
      <label className="block max-w-xs text-sm font-medium text-slate-900">
        {fi.records.nextReview}
        <input
          type="date"
          value={nextReview}
          onChange={(e) => setNextReview(e.target.value)}
          className={`mt-1 ${field}`}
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
        {busy ? fi.records.saving : fi.records.saveRisks}
      </button>
    </form>
  );
}
