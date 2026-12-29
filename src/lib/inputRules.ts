/** Rules for typed values, shared by the forms and the server. */
import { calcAge, localDay } from './format.js';
import type { Vitals } from './medical.js';

export const PHONE_HINT = 'Such as 0917 123 4567 or 02 8123 4567.';

/** Digits only, with +63 written as 0, so one number is always compared the same way */
export const phoneDigits = (value: string | null | undefined): string => {
  const digits = (value ?? '').replace(/\D/g, '');
  return /^63\d{9,10}$/.test(digits) ? `0${digits.slice(2)}` : digits;
};

/** Null for an empty number, because the number is optional */
export function phoneError(value: string | null | undefined): string | null {
  const text = (value ?? '').trim();
  if (!text) return null;
  const digits = phoneDigits(text);
  const known = /^09\d{9}$/.test(digits)             // mobile
    || /^0[2-8]\d{8,9}$/.test(digits)                // landline with area code
    || /^[2-9]\d{6,7}$/.test(digits)                 // landline without area code
    || (/^\+(?!63)/.test(text) && /^\d{8,15}$/.test(digits)); // another country
  return known && /^\+?[\d\s().-]+$/.test(text) ? null : 'Check the contact number. Use a format such as 0917 123 4567 or 02 8123 4567.';
}

export const MAX_AGE = 130;

/** `today` is the clinic day, "2026-12-30" */
export function birthError(value: string | null | undefined, today: string = localDay()): string | null {
  if (!value) return null;
  const age = /^\d{4}-\d{2}-\d{2}$/.test(value) && value <= today ? calcAge(value, new Date(`${today}T00:00`)) : null;
  return age === null || age > MAX_AGE ? 'Check the date of birth.' : null;
}

export const hasReading = (vitals: Partial<Vitals> | null | undefined): boolean =>
  Object.values(vitals ?? {}).some(v => v !== null && v !== undefined);

export const EMPTY_CONSULTATION = 'Write the findings, the assessment and plan, or at least one vital sign.';

export const isEmptyConsultation = (c: { subjective_clinical_findings?: string | null; assessment_plan?: string | null; vitals?: Partial<Vitals> | null }): boolean =>
  !c.subjective_clinical_findings?.trim() && !c.assessment_plan?.trim() && !hasReading(c.vitals);

/** A likely typing mistake. It is only a question, the reading can still be saved. */
export function bloodPressureQuestion(vitals: Partial<Vitals> | null | undefined): string | null {
  const [high, low] = [vitals?.bp_systolic ?? null, vitals?.bp_diastolic ?? null];
  if (high === null && low === null) return null;
  if (high === null) return 'The systolic number is missing.';
  if (low === null) return 'The diastolic number is missing.';
  return low >= high ? `The diastolic number (${low}) is not lower than the systolic number (${high}).` : null;
}
