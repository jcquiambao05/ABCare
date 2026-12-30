import { useState } from 'react';
import type { Vitals } from '../lib/medical';
import { useChanged, useUnsaved } from '../hooks/useUnsaved';
import { formatDate, localDay } from '../lib/format';
import { EMPTY_CONSULTATION, isEmptyConsultation, vitalsError, vitalsQuestion } from '../lib/inputRules';
import type { ConsultationRecord } from '../types/index';
import { Tooltip, TOOLTIPS } from './Tooltip';
import { Button, ConfirmDialog, Input, Notice, Textarea } from './ui';

export type SavedConsultation = ConsultationRecord & { vitals?: Partial<Vitals> | null; doctor_notes?: string | null };

export interface ConsultationDraft {
  date: string;
  subjective_clinical_findings: string;
  assessment_plan: string;
  /** Null when no reading is filled in */
  vitals: Partial<Vitals> | null;
}

const VITAL_FIELDS: { key: keyof Vitals; label: string; unit: string; help: string; step?: string }[] = [
  { key: 'bp_systolic', label: 'Systolic', unit: 'mmHg', help: TOOLTIPS.bp },
  { key: 'bp_diastolic', label: 'Diastolic', unit: 'mmHg', help: TOOLTIPS.bp },
  { key: 'heart_rate', label: 'Heart rate', unit: 'bpm', help: TOOLTIPS.hr },
  { key: 'temp_celsius', label: 'Temp', unit: '°C', help: TOOLTIPS.temp, step: '0.1' },
  { key: 'spo2', label: 'SpO₂', unit: '%', help: TOOLTIPS.spo2 },
  { key: 'weight_kg', label: 'Weight', unit: 'kg', help: TOOLTIPS.weight, step: '0.1' },
  { key: 'height_cm', label: 'Height', unit: 'cm', help: TOOLTIPS.height, step: '0.1' },
];

/** New consultation without a record, or an edit of the one given. */
export default function ConsultationForm({ record, saving, error, onSave, onCancel }: {
  record?: SavedConsultation;
  saving: boolean;
  error: string;
  onSave: (draft: ConsultationDraft) => void;
  onCancel: () => void;
}) {
  const [date, setDate] = useState(localDay());
  const [findings, setFindings] = useState(record?.subjective_clinical_findings ?? '');
  const [plan, setPlan] = useState(record?.assessment_plan ?? '');
  const [vitals, setVitals] = useState<Partial<Record<keyof Vitals, string>>>(() =>
    Object.fromEntries(VITAL_FIELDS.map(({ key }) => [key, record?.vitals?.[key] != null ? String(record.vitals[key]) : ''])));

  useUnsaved('consultation', useChanged([date, findings, plan, vitals]));

  const [problem, setProblem] = useState<string | null>(null);
  const [question, setQuestion] = useState<string | null>(null);

  const save = (confirmed = false) => {
    const readings = Object.entries(vitals)
      .filter(([, value]) => value?.trim() && !Number.isNaN(Number(value)))
      .map(([key, value]) => [key, Number(value)]);
    const draft: ConsultationDraft = { date, subjective_clinical_findings: findings, assessment_plan: plan, vitals: readings.length ? Object.fromEntries(readings) : null };
    const wrong = isEmptyConsultation(draft) ? EMPTY_CONSULTATION : vitalsError(draft.vitals);
    setProblem(wrong);
    if (wrong) return;
    const doubt = vitalsQuestion(draft.vitals);
    if (doubt && !confirmed) { setQuestion(doubt); return; }
    setQuestion(null);
    onSave(draft);
  };

  return (
    <form className="fade-in flex flex-col gap-4 rounded-card border border-accent p-4" onSubmit={e => { e.preventDefault(); save(); }}>
      <h3 className="text-15 font-semibold">{record ? `Edit consultation, ${formatDate(record.date)}` : 'New consultation'}</h3>
      {error && <Notice tone="danger">{error}</Notice>}
      {!record && <Input type="date" label="Date" max={localDay()} value={date} onChange={e => setDate(e.target.value)} required className="max-w-[240px]" />}
      <fieldset>
        <legend className="mb-2 text-13 font-semibold">Vitals <span className="font-normal text-text-muted">(optional)</span></legend>
        <div className="grid grid-cols-2 gap-3 @md:grid-cols-3 @2xl:grid-cols-4">
          {VITAL_FIELDS.map(({ key, label, unit, help, step = '1' }) => (
            <Input key={key} type="number" min="0" step={step} label={label} labelAside={<Tooltip text={help} />} value={vitals[key]}
              onChange={e => setVitals(v => ({ ...v, [key]: e.target.value }))} inputClassName="pr-12"
              trailing={<span className="pr-2 text-12 text-text-muted">{unit}</span>} />
          ))}
        </div>
      </fieldset>
      <div className="grid gap-4 @2xl:grid-cols-2">
        <Textarea label="Subjective and clinical findings" rows={4} value={findings} onChange={e => setFindings(e.target.value)} data-autofocus autoFocus />
        <Textarea label="Assessment and plan" rows={4} value={plan} onChange={e => setPlan(e.target.value)} />
      </div>
      {problem && <Notice tone="danger">{problem}</Notice>}
      <div className="flex justify-end gap-2">
        <Button onClick={onCancel} disabled={saving}>Cancel</Button>
        <Button type="submit" variant="primary" disabled={saving}>{saving ? 'Saving…' : record ? 'Save changes' : 'Save consultation'}</Button>
      </div>
      {question && (
        <ConfirmDialog title="Check the vitals" message={question} confirmLabel="Save anyway" cancelLabel="Go back"
          onCancel={() => setQuestion(null)} onConfirm={() => save(true)} />
      )}
    </form>
  );
}
