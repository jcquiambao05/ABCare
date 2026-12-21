// Labels and vitals rules shared by the patient record, the forms and the printout.

export const PAST_MEDICAL_LABELS = {
  hypertension: 'Hypertension',
  heart_disease: 'Heart disease',
  diabetes_mellitus: 'Diabetes mellitus',
  bronchial_asthma: 'Bronchial asthma',
  tuberculosis: 'Tuberculosis',
  chronic_kidney_disease: 'Chronic kidney disease',
  thyroid_disease: 'Thyroid disease',
  allergies: 'Allergies',
  surgeries: 'Surgeries',
  others: 'Others',
} as const;

export const SOCIAL_LABELS = {
  smoker: 'Smoker',
  alcohol_intake: 'Alcohol intake',
  exposures: 'Exposures',
  others: 'Others',
} as const;

export const FAMILY_LABELS = {
  hypertension: 'Hypertension',
  diabetes_mellitus: 'Diabetes mellitus',
  bronchial_asthma: 'Bronchial asthma',
  cancer: 'Cancer',
  others: 'Others',
} as const;

export interface Finding { key: string; label: string; notes: string; }

/** Only what is checked. Past medical entries are {checked, notes}; the others are plain true or false. */
export function positiveFindings(section: Record<string, any> | null | undefined, labels: Record<string, string>): Finding[] {
  return Object.entries(labels).flatMap(([key, label]) => {
    const value = section?.[key];
    const checked = typeof value === 'object' && value !== null ? !!value.checked : !!value;
    if (!checked) return [];
    const notes = (typeof value === 'object' && value.notes) || (key === 'others' && section?.others_notes) || '';
    return [{ key, label, notes: String(notes).trim() }];
  });
}

export interface Vitals {
  bp_systolic: number | null;
  bp_diastolic: number | null;
  temp_celsius: number | null;
  heart_rate: number | null;
  spo2: number | null;
  weight_kg: number | null;
  height_cm: number | null;
}

// Adult ranges, the same as the help text beside each vitals field
const ADULT_RANGES = {
  bp: { systolic: 120, diastolic: 80 },
  temp: { low: 36.5, high: 37.5 },
  heartRate: { low: 60, high: 100 },
  spo2: { low: 95 },
};

type Flag = 'High' | 'Low' | null;

const outside = (value: number, range: { low?: number; high?: number }): Flag =>
  range.high !== undefined && value > range.high ? 'High' : range.low !== undefined && value < range.low ? 'Low' : null;

export interface VitalReading { label: string; value: string; unit: string; flag: Flag; }

/** The six vitals in display order. Flags are for adults only, because the ranges are adult ranges. */
export function readVitals(vitals: Partial<Vitals> | null | undefined, age: number | null): VitalReading[] {
  const v = vitals ?? {};
  const adult = age === null || age >= 18;
  const flag = (value: number | null | undefined, range: { low?: number; high?: number }): Flag =>
    adult && value ? outside(value, range) : null;
  const text = (value: number | null | undefined) => (value ? String(value) : '');
  const bmi = v.weight_kg && v.height_cm ? (v.weight_kg / (v.height_cm / 100) ** 2).toFixed(1) : '';
  return [
    {
      label: 'BP',
      value: v.bp_systolic && v.bp_diastolic ? `${v.bp_systolic}/${v.bp_diastolic}` : '',
      unit: 'mmHg',
      flag: flag(v.bp_systolic, { high: ADULT_RANGES.bp.systolic }) ?? flag(v.bp_diastolic, { high: ADULT_RANGES.bp.diastolic }),
    },
    { label: 'Heart rate', value: text(v.heart_rate), unit: 'bpm', flag: flag(v.heart_rate, ADULT_RANGES.heartRate) },
    { label: 'Temp', value: text(v.temp_celsius), unit: '°C', flag: flag(v.temp_celsius, ADULT_RANGES.temp) },
    { label: 'SpO₂', value: text(v.spo2), unit: '%', flag: flag(v.spo2, ADULT_RANGES.spo2) },
    { label: 'Weight', value: text(v.weight_kg), unit: 'kg', flag: null },
    { label: 'BMI', value: bmi, unit: '', flag: null },
  ];
}
