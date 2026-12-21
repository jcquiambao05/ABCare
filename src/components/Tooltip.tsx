/** A small ? that explains a field on hover or keyboard focus */
export function Tooltip({ text }: { text: string }) {
  return (
    <span tabIndex={0} role="note" aria-label={text} className="group relative ml-1 inline-flex cursor-help rounded-full align-middle">
      <span aria-hidden className="flex size-4 items-center justify-center rounded-full bg-muted-bg text-11 font-medium leading-none text-text-muted">?</span>
      <span aria-hidden className="pointer-events-none absolute left-1/2 top-5 z-50 hidden w-52 -translate-x-1/2 rounded-panel border border-border
        bg-surface px-3 py-2 text-12 font-normal text-text-2 shadow-pop group-hover:block group-focus-visible:block">
        {text}
      </span>
    </span>
  );
}

// ── Pre-built tooltip definitions for reuse across the app ───────────────────

export const TOOLTIPS = {
  // Vitals
  bp:     'Blood Pressure. Format: systolic/diastolic (e.g. 120/80 mmHg). Normal adult: below 120/80.',
  hr:     'Heart Rate in beats per minute. Normal resting: 60–100 bpm.',
  temp:   'Body temperature in Celsius. Normal: 36.5–37.5°C. Fever: above 37.8°C.',
  spo2:   'Blood oxygen saturation (%). Normal: 95–100%. Below 90% requires immediate attention.',
  rr:     'Respiratory Rate — breaths per minute. Normal adult: 12–20 breaths/min.',
  weight: 'Patient weight in kilograms.',
  height: 'Patient height in centimeters.',

  // Patient directory
  verified:    'Doctor has reviewed and confirmed this patient\'s information is accurate and complete.',
  archive:     'Hides this patient from the directory. All records are preserved. Can be restored by Super Admin.',
  referredBy:  'Name of the doctor, clinic, or person who referred this patient to the clinic.',

  // Appointments
  frequency:   'How often this appointment repeats. Select "Once" if it does not repeat.',
  bookingType: 'Walk-in: patient arrived without a prior appointment. Standard: scheduled in advance.',
  noShow:      'Patient did not arrive for this appointment. The system marks this automatically each midnight.',

  // Auth / Settings
  mfa:         'Two-Factor Authentication. Adds a second login step using a 6-digit code from Google Authenticator. Strongly recommended.',
  displayName: 'The name shown in the sidebar. Does not affect your login email.',
  doctorNotes: 'Only visible to Doctor/Admin. Staff members cannot see or edit this field.',

  // Chat
  aiLocal:     'This assistant runs on the clinic\'s own computer using Ollama. No data is sent to the internet.',
  faqMode:     'The AI assistant is optional. This FAQ answers common questions without AI.',
} as const;
