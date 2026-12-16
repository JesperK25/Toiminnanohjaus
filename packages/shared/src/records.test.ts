import {
  CARE_PLAN_AREAS,
  CARE_PLAN_AREA_LABEL,
  MEDICATION_TIMES,
  MEDICATION_TIME_LABEL,
  RISK_CATEGORIES,
  RISK_CATEGORY_LABEL,
  RISK_LEVELS,
  RISK_LEVEL_LABEL,
  attachmentUrl,
  formatFileSize,
  medicationTimesLabel,
} from './records';

describe('client record labels', () => {
  it('every value the database accepts has a Finnish label', () => {
    for (const area of CARE_PLAN_AREAS) expect(CARE_PLAN_AREA_LABEL[area]).toBeTruthy();
    for (const time of MEDICATION_TIMES) expect(MEDICATION_TIME_LABEL[time]).toBeTruthy();
    for (const category of RISK_CATEGORIES) expect(RISK_CATEGORY_LABEL[category]).toBeTruthy();
    for (const level of RISK_LEVELS) expect(RISK_LEVEL_LABEL[level]).toBeTruthy();
  });

  it('says when a medication is given', () => {
    expect(medicationTimesLabel({ times: ['morning', 'evening'], as_needed: false })).toBe(
      'Aamu, Ilta',
    );
    expect(medicationTimesLabel({ times: [], as_needed: true })).toBe('Tarvittaessa');
    expect(medicationTimesLabel({ times: ['night'], as_needed: true })).toBe('Yö ja tarvittaessa');
  });

  it('formats file sizes the Finnish way', () => {
    expect(formatFileSize(300)).toBe('1 kt');
    expect(formatFileSize(850 * 1024)).toBe('850 kt');
    expect(formatFileSize(1.25 * 1024 * 1024)).toBe('1,3 Mt');
  });

  it('puts the signed path after the app’s own Supabase URL', () => {
    expect(attachmentUrl('http://127.0.0.1:55321/', '/storage/v1/object/sign/a/b?token=x')).toBe(
      'http://127.0.0.1:55321/storage/v1/object/sign/a/b?token=x',
    );
  });
});
