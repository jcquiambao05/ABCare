/** Server checks of what the browser sends. The messages are shown to the user. */
import fs from 'node:fs';
import path from 'node:path';
import { calcAge } from '../lib/format.js';
import { birthError, MAX_AGE, phoneError, vitalsError } from '../lib/inputRules.js';
import { clinicToday } from './clinicDate.js';

export class InputError extends Error {}

/** Field in the request: name on the screen and the most characters it takes */
const TEXT_FIELDS: Record<string, [label: string, max: number]> = {
  full_name: ['Patient name', 200], gender: ['Sex', 50], civil_status: ['Civil status', 50], address: ['Address', 500],
  contact_number: ['Contact number', 50], occupation: ['Occupation', 200], referred_by: ['Referred by', 200],
  subjective_clinical_findings: ['Subjective and clinical findings', 10000], assessment_plan: ['Assessment and plan', 10000],
  reviewer_notes: ['Reviewer notes', 10000], doctor_notes: ['Doctor notes', 10000],
  maintenance_medications_text: ['Maintenance medications', 5000], travel_history: ['Travel history', 5000],
  medication_name: ['Medicine name', 300], dosage: ['Quantity', 300], frequency: ['Frequency', 300], duration: ['Duration', 300], instructions: ['Remarks', 2000],
  procedure_type: ['Procedure', 100], custom_type: ['Procedure name', 200], description: ['Description', 5000],
  remarks: ['Remarks', 2000], title: ['Title', 200], notes: ['Notes', 5000], reason: ['Reason', 500], message: ['Message', 5000],
  // Accounts
  name: ['Name', 200], display_name: ['Display name', 200], email: ['Email', 254], role: ['Role', 50],
  password: ['Password', 200], confirmPassword: ['Password', 200], currentPassword: ['Password', 200], newPassword: ['Password', 200],
  otp: ['Code', 50], mfaCode: ['Code', 50], tempToken: ['Sign in', 4000], setupToken: ['Sign in', 4000],
};
const MAX_TEXT = 20000;

function checkText(value: unknown): void {
  if (typeof value === 'string') {
    if (value.length > MAX_TEXT) throw new InputError('A text is too long. Make it shorter and save again.');
    if (value.includes('\0')) throw new InputError('A text has a character that cannot be saved. Type it again.');
  } else if (value && typeof value === 'object') Object.values(value).forEach(checkText);
}

/** Type and length of every text in a request. Throws InputError. */
export function checkBody(body: unknown): void {
  if (!body || typeof body !== 'object') return;
  for (const [key, value] of Object.entries(body)) {
    if (key === 'signature_data_url') continue; // an image, checked when it is saved
    const field = Object.hasOwn(TEXT_FIELDS, key) ? TEXT_FIELDS[key] : null;
    if (field && value !== null && value !== undefined) {
      const [label, max] = field;
      if (typeof value !== 'string') throw new InputError(`${label} is not valid.`);
      if (value.length > max) throw new InputError(`${label} is too long. The limit is ${max} characters.`);
    }
    checkText(value);
  }
}

export const isDay = (value: unknown): value is string =>
  typeof value === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(value) && !Number.isNaN(Date.parse(value)) && new Date(value).toISOString().startsWith(value);

/** The columns of a patient, checked. `savedPhone` is the number already in the record: an old number is not refused. */
export function patientValues(body: any, savedPhone: string | null = null) {
  if (!body.full_name?.trim()) throw new InputError('Patient name is required.');
  const phone = body.contact_number?.trim() || null;
  const wrongPhone = phone !== (savedPhone?.trim() || null) && phoneError(phone);
  if (wrongPhone) throw new InputError(wrongPhone);

  const born = body.date_of_birth || null;
  const today = clinicToday();
  if (born !== null && (!isDay(born) || birthError(born, today))) throw new InputError('Check the date of birth.');
  const typed = body.age === '' || body.age === null || body.age === undefined ? null : Number(body.age);
  const age = born ? calcAge(born, new Date(`${today}T00:00`)) : typed;
  if (age !== null && (!Number.isInteger(age) || age < 0 || age > MAX_AGE)) throw new InputError('Check the age.');

  return [body.full_name.trim(), age, body.gender || null, born, body.civil_status || null, body.address || null, phone, body.occupation || null, body.referred_by || null];
}

const VITALS = ['bp_systolic', 'bp_diastolic', 'temp_celsius', 'heart_rate', 'spo2', 'weight_kg', 'height_cm'];

/** Known readings that are numbers and inside the approved limits, see VITAL_LIMITS */
export function checkVitals(vitals: unknown): void {
  if (vitals === null || vitals === undefined) return;
  const valid = typeof vitals === 'object' && !Array.isArray(vitals)
    && Object.entries(vitals).every(([key, v]) => VITALS.includes(key) && (v === null || (typeof v === 'number' && Number.isFinite(v) && v >= 0)));
  if (!valid) throw new InputError('Check the vitals. Use numbers only.');
  const impossible = vitalsError(vitals);
  if (impossible) throw new InputError(impossible);
}

/** Weekly clinic hours of a doctor. A missing slot length or number of patients gets the default. */
export function checkSchedule(body: any): void {
  const whole = (value: unknown, min: number, max: number) => Number.isInteger(value) && (value as number) >= min && (value as number) <= max;
  const isTime = (value: unknown) => typeof value === 'string' && /^([01]\d|2[0-3]):[0-5]\d(:[0-5]\d)?$/.test(value);
  if (!whole(body.day_of_week, 0, 6)) throw new InputError('Check the day of the clinic hours.');
  if (!isTime(body.start_time) || !isTime(body.end_time) || body.end_time <= body.start_time) throw new InputError('Check the clinic hours. The end must be after the start.');
  if (!whole(body.slot_duration_minutes ?? 30, 5, 480)) throw new InputError('Check the slot length.');
  if (!whole(body.max_patients_per_slot ?? 1, 1, 100)) throw new InputError('Check the number of patients per slot.');
}

/** Checkbox groups of the medical history */
export function checkHistory(body: any): void {
  for (const key of ['past_medical', 'personal_social_history', 'family_history']) {
    const value = body[key];
    if (value !== null && value !== undefined && (typeof value !== 'object' || Array.isArray(value))) throw new InputError('The medical history is not valid.');
  }
}

/** What the first bytes of a file say it is */
function kindOf(file: string): 'jpg' | 'png' | 'webp' | 'pdf' | null {
  const start = Buffer.alloc(1024);
  const handle = fs.openSync(file, 'r');
  try { fs.readSync(handle, start, 0, start.length, 0); } finally { fs.closeSync(handle); }
  if (start.subarray(0, 3).toString('hex') === 'ffd8ff') return 'jpg';
  if (start.subarray(0, 8).toString('hex') === '89504e470d0a1a0a') return 'png';
  if (start.toString('latin1', 0, 4) === 'RIFF' && start.toString('latin1', 8, 12) === 'WEBP') return 'webp';
  return start.includes('%PDF-') ? 'pdf' : null; // some scanners write a few bytes before it
}
const MIME = { jpg: 'image/jpeg', png: 'image/png', webp: 'image/webp', pdf: 'application/pdf' };

/** Checks the real content of a saved upload. A photo with the wrong ending, such as a PNG named .jpg, gets the right one. */
export function checkUpload(file: Express.Multer.File, allowed: readonly string[]): void {
  const kind = kindOf(file.path);
  if (!kind || !allowed.includes(MIME[kind])) throw new InputError('This file is damaged or is not the type its name says.');
  if (MIME[kind] === file.mimetype) return;
  const name = `${path.parse(file.filename).name}.${kind}`;
  const target = path.join(path.dirname(file.path), name);
  fs.renameSync(file.path, target);
  Object.assign(file, { filename: name, path: target, mimetype: MIME[kind] });
}
