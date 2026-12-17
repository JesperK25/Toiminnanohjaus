'use client';

import { fi } from '@/lib/fi';

/** Form state: 'HH:mm' times (Helsinki), duration as typed, '' = no qualification. */
export interface VisitTimeValues {
  start: string;
  end: string;
  durationMin: string;
  qualificationId: string;
}

interface VisitTimeFieldsProps {
  values: VisitTimeValues;
  onChange: (values: VisitTimeValues) => void;
  qualifications: Record<string, string>;
  durationMin: number;
  durationMax: number;
  disabled?: boolean;
}

const inputClass =
  'mt-1 w-full rounded-md border border-slate-300 bg-white px-3 py-2 text-sm font-normal text-slate-900 ' +
  'focus-visible:outline-2 focus-visible:outline-indigo-600 disabled:bg-slate-50';

/** Time window, duration and required qualification: shared by "new visit" and the visit panel. */
export function VisitTimeFields({
  values,
  onChange,
  qualifications,
  durationMin,
  durationMax,
  disabled = false,
}: VisitTimeFieldsProps) {
  const set = (patch: Partial<VisitTimeValues>) => onChange({ ...values, ...patch });

  return (
    <div className="space-y-4">
      <div className="grid grid-cols-3 gap-3">
        <label className="block text-sm font-medium text-slate-900">
          {fi.visitForm.start}
          <input
            type="time"
            required
            value={values.start}
            onChange={(e) => set({ start: e.target.value })}
            disabled={disabled}
            className={inputClass}
          />
        </label>
        <label className="block text-sm font-medium text-slate-900">
          {fi.visitForm.end}
          <input
            type="time"
            required
            value={values.end}
            onChange={(e) => set({ end: e.target.value })}
            disabled={disabled}
            className={inputClass}
          />
        </label>
        <label className="block text-sm font-medium text-slate-900">
          {fi.visitForm.duration}
          <input
            type="number"
            inputMode="numeric"
            required
            min={durationMin}
            max={durationMax}
            step={5}
            value={values.durationMin}
            onChange={(e) => set({ durationMin: e.target.value })}
            disabled={disabled}
            className={inputClass}
          />
        </label>
      </div>
      <label className="block text-sm font-medium text-slate-900">
        {fi.visitForm.qualification}
        <select
          value={values.qualificationId}
          onChange={(e) => set({ qualificationId: e.target.value })}
          disabled={disabled}
          className={inputClass}
        >
          <option value="">{fi.visitForm.noQualification}</option>
          {Object.entries(qualifications)
            .sort(([, a], [, b]) => a.localeCompare(b, 'fi'))
            .map(([id, name]) => (
              <option key={id} value={id}>
                {name}
              </option>
            ))}
        </select>
      </label>
    </div>
  );
}
