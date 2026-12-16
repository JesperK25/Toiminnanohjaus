/**
 * Client records in the client menu (phase 2): care plan, medications, risk assessment,
 * attachments. The shapes the RPCs return, the fixed lists the database accepts, and
 * their Finnish labels, so the web and mobile apps say the same thing.
 * Keep the lists in sync with supabase/migrations/20261218090000_client_records.sql.
 */

export const CARE_PLAN_AREAS = [
  'daily_living',
  'nutrition',
  'mobility',
  'medication',
  'health',
  'social',
] as const;
export type CarePlanArea = (typeof CARE_PLAN_AREAS)[number];

export const CARE_PLAN_AREA_LABEL: Record<CarePlanArea, string> = {
  daily_living: 'Päivittäiset toimet',
  nutrition: 'Ravitsemus',
  mobility: 'Liikkuminen',
  medication: 'Lääkehoito',
  health: 'Terveydentila',
  social: 'Sosiaalinen tuki',
};

export const MEDICATION_TIMES = ['morning', 'noon', 'evening', 'night'] as const;
export type MedicationTime = (typeof MEDICATION_TIMES)[number];

export const MEDICATION_TIME_LABEL: Record<MedicationTime, string> = {
  morning: 'Aamu',
  noon: 'Päivä',
  evening: 'Ilta',
  night: 'Yö',
};

export const RISK_CATEGORIES = [
  'falls',
  'pressure_ulcer',
  'nutrition',
  'medication',
  'cognition',
  'home_safety',
  'staff_safety',
  'infection',
] as const;
export type RiskCategory = (typeof RISK_CATEGORIES)[number];

export const RISK_CATEGORY_LABEL: Record<RiskCategory, string> = {
  falls: 'Kaatuminen',
  pressure_ulcer: 'Painehaava',
  nutrition: 'Ravitsemus',
  medication: 'Lääkehoito',
  cognition: 'Muisti ja ymmärrys',
  home_safety: 'Kodin turvallisuus',
  staff_safety: 'Hoitajan turvallisuus',
  infection: 'Infektiot',
};

export const RISK_LEVELS = ['high', 'medium', 'low'] as const;
export type RiskLevel = (typeof RISK_LEVELS)[number];

export const RISK_LEVEL_LABEL: Record<RiskLevel, string> = {
  high: 'Suuri',
  medium: 'Kohtalainen',
  low: 'Pieni',
};

export const ATTACHMENT_BUCKET = 'client-attachments';
export const ATTACHMENT_MAX_BYTES = 10 * 1024 * 1024;
export const ATTACHMENT_MIME_TYPES = ['application/pdf', 'image/jpeg', 'image/png'] as const;

export const CARE_PLAN_GOALS_MAX_LENGTH = 2000;
export const CARE_PLAN_TEXT_MAX_LENGTH = 1000;
export const RISK_MEASURES_MAX_LENGTH = 1000;

export interface CarePlanSection {
  area: CarePlanArea;
  need: string;
  actions: string;
}

/** get_client_care_plan; null when the client has no plan yet. */
export interface CarePlan {
  id: string;
  version: number;
  goals: string;
  sections: CarePlanSection[];
  review_date: string | null;
  created_by_name: string;
  created_at: string;
}

/** One row of get_client_medications (current medications only). */
export interface Medication {
  id: string;
  name: string;
  strength: string | null;
  dose: string;
  times: MedicationTime[];
  as_needed: boolean;
  purpose: string | null;
  instructions: string | null;
  started_on: string;
  created_by_name: string;
}

export interface RiskItem {
  category: RiskCategory;
  level: RiskLevel;
  measures: string;
}

/** get_client_risks; null when the client has not been assessed yet. */
export interface RiskAssessment {
  id: string;
  version: number;
  items: RiskItem[];
  summary: string | null;
  next_review: string | null;
  assessed_by_name: string;
  assessed_at: string;
}

/** One row of get_client_attachments (archived ones are left out). */
export interface ClientAttachment {
  id: string;
  title: string;
  file_name: string;
  mime_type: string;
  size_bytes: number;
  uploaded_by_name: string;
  created_at: string;
}

/** The attachment-url Edge Function's answer. `path` goes after the Supabase URL. */
export interface AttachmentUrl {
  path: string;
  expires_in: number;
  file_name: string;
  mime_type: string;
}

/** "Aamu, ilta" or "Tarvittaessa". */
export function medicationTimesLabel(m: Pick<Medication, 'times' | 'as_needed'>): string {
  const times = m.times.map((t) => MEDICATION_TIME_LABEL[t]).join(', ');
  if (m.as_needed) return times === '' ? 'Tarvittaessa' : `${times} ja tarvittaessa`;
  return times;
}

/** "1,2 Mt" / "850 kt", the way Finnish file sizes are usually written. */
export function formatFileSize(bytes: number): string {
  if (bytes >= 1024 * 1024) {
    return `${(bytes / (1024 * 1024)).toFixed(1).replace('.', ',')} Mt`;
  }
  return `${Math.max(1, Math.round(bytes / 1024))} kt`;
}

/** Full URL of a signed file path from attachment-url. */
export function attachmentUrl(supabaseUrl: string, signedPath: string): string {
  return `${supabaseUrl.replace(/\/+$/, '')}${signedPath}`;
}
