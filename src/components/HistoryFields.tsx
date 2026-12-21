import type { ReactNode } from 'react';
import { FAMILY_LABELS, PAST_MEDICAL_LABELS, SOCIAL_LABELS } from '../lib/medical';
import type { PatientMedicalHistory } from '../types/index';
import { Checkbox, Input, Textarea } from './ui';

type Section = Record<string, any>;

/** What POST /api/patients/:id/medical-history takes */
export interface HistoryForm {
  past_medical: Section;
  maintenance_medications_text: string;
  travel_history: string;
  personal_social_history: Section;
  family_history: Section;
}

/** Fills the form from a saved history, or an empty one for a new patient. Every checkbox is always listed. */
export function historyForm(saved?: Partial<PatientMedicalHistory> | null): HistoryForm {
  const flags = (labels: Record<string, string>, section?: Section | null) =>
    ({ ...Object.fromEntries(Object.keys(labels).map(k => [k, false])), ...section });
  return {
    past_medical: Object.fromEntries(Object.keys(PAST_MEDICAL_LABELS).map(key => {
      const entry = (saved?.past_medical as Section | undefined)?.[key];
      return [key, { checked: !!entry?.checked, notes: entry?.notes ?? '' }];
    })),
    maintenance_medications_text: saved?.maintenance_medications_text ?? '',
    travel_history: saved?.travel_history ?? '',
    personal_social_history: flags(SOCIAL_LABELS, saved?.personal_social_history),
    family_history: flags(FAMILY_LABELS, saved?.family_history),
  };
}

function Group({ title, children }: { title: string; children: ReactNode }) {
  return (
    <fieldset className="min-w-0 rounded-card border border-border p-4">
      <legend className="px-1 text-13 font-semibold text-text">{title}</legend>
      {children}
    </fieldset>
  );
}

// Older records may hold {checked, notes} where a plain true or false is expected
const isOn = (value: any) => (value && typeof value === 'object' ? !!value.checked : !!value);

function FlagList({ labels, value, onChange }: { labels: Record<string, string>; value: Section; onChange: (next: Section) => void }) {
  return (
    <>
      {Object.entries(labels).map(([key, label]) => (
        <div key={key}>
          <Checkbox checked={isOn(value[key])}
            onChange={on => onChange({ ...value, [key]: value[key] && typeof value[key] === 'object' ? { ...value[key], checked: on } : on })}>
            {label}
          </Checkbox>
          {key === 'others' && isOn(value.others) && (
            <Input aria-label={`${label}, details`} placeholder="Please specify" value={value.others_notes ?? ''} className="mb-1 ml-[26px]"
              onChange={e => onChange({ ...value, others_notes: e.target.value })} />
          )}
        </div>
      ))}
    </>
  );
}

/** The full medical history checklist, for a new patient and for editing a record */
export default function HistoryFields({ value, onChange, medicationExtra }: {
  value: HistoryForm;
  onChange: (next: HistoryForm) => void;
  /** Goes under the medications, such as the photo upload */
  medicationExtra?: ReactNode;
}) {
  const past = value.past_medical;
  return (
    <div className="grid grid-cols-1 gap-4 @xl:grid-cols-2">
      <Group title="Past medical history">
        {Object.entries(PAST_MEDICAL_LABELS).map(([key, label]) => (
          <div key={key}>
            <Checkbox checked={past[key].checked} onChange={checked => onChange({ ...value, past_medical: { ...past, [key]: { ...past[key], checked } } })}>{label}</Checkbox>
            {past[key].checked && (
              <Input aria-label={`${label}, notes`} placeholder="Notes" value={past[key].notes} className="mb-1 ml-[26px]"
                onChange={e => onChange({ ...value, past_medical: { ...past, [key]: { ...past[key], notes: e.target.value } } })} />
            )}
          </div>
        ))}
      </Group>
      <div className="flex min-w-0 flex-col gap-4">
        <Group title="Personal and social history">
          <FlagList labels={SOCIAL_LABELS} value={value.personal_social_history} onChange={next => onChange({ ...value, personal_social_history: next })} />
        </Group>
        <Group title="Family history">
          <FlagList labels={FAMILY_LABELS} value={value.family_history} onChange={next => onChange({ ...value, family_history: next })} />
        </Group>
      </div>
      <div>
        <Textarea label="Maintenance medications" placeholder="One medicine per line" value={value.maintenance_medications_text}
          onChange={e => onChange({ ...value, maintenance_medications_text: e.target.value })} />
        {medicationExtra}
      </div>
      <Textarea label="Travel history" value={value.travel_history} onChange={e => onChange({ ...value, travel_history: e.target.value })} />
    </div>
  );
}
