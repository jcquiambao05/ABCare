import { useState, type ReactNode } from 'react';
import { Pencil, Upload } from 'lucide-react';
import { useChanged, useUnsaved } from '../hooks/useUnsaved';
import { api } from '../lib/api';
import { findDuplicate } from '../lib/duplicates';
import { ageOf, calcAge, EMPTY, formatDate, formatPhone, localDay, photoUrl } from '../lib/format';
import { birthError, PHONE_HINT, phoneError } from '../lib/inputRules';
import { FAMILY_LABELS, PAST_MEDICAL_LABELS, positiveFindings, readVitals } from '../lib/medical';
import { askUnsaved } from '../lib/unsaved';
import type { Patient, PatientMedicalHistory } from '../types/index';
import type { SavedConsultation } from './ConsultationForm';
import { ReviewPill, TimelineItem } from './ConsultationTimeline';
import PatientConsent from './PatientConsent';
import { Avatar, Button, buttonClass, Input, Notice, Select, Textarea } from './ui';

function Section({ title, aside, children }: { title: string; aside?: ReactNode; children: ReactNode }) {
  return (
    <section>
      <div className="mb-2 flex min-h-[30px] items-center justify-between gap-2">
        <h3 className="text-14 font-semibold">{title}</h3>
        {aside}
      </div>
      {children}
    </section>
  );
}

const DETAIL_FIELDS = ['full_name', 'age', 'gender', 'date_of_birth', 'civil_status', 'contact_number', 'occupation', 'referred_by', 'address'] as const;
type Details = Record<(typeof DETAIL_FIELDS)[number], string>;

/** Keeps a value that is not in the list, so an older record is not changed by opening the form */
const withSaved = (options: string[], saved: string) => (saved && !options.includes(saved) ? [saved, ...options] : options);

function DetailsForm({ patient, onSaved, onCancel }: { patient: Patient; onSaved: () => Promise<void>; onCancel: () => void }) {
  const [form, setForm] = useState<Details>(() => ({
    ...Object.fromEntries(DETAIL_FIELDS.map(k => [k, String(patient[k] ?? '')])) as Details,
    age: String(ageOf(patient) ?? ''),
    date_of_birth: localDay(patient.date_of_birth || null),
  }));
  const [photo, setPhoto] = useState<{ file: File; preview: string } | null>(null);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const [wrong, setWrong] = useState<{ phone?: string | null; birth?: string | null }>({});
  const [duplicate, setDuplicate] = useState<Patient | null>(null);

  useUnsaved('details', useChanged([form, photo?.preview]));

  const bind = (key: keyof Details) => ({
    value: form[key],
    onChange: (e: { target: { value: string } }) => setForm(f => ({ ...f, [key]: e.target.value })),
  });

  // An old number that does not fit the format can stay as it is
  const checkPhone = () => (form.contact_number.trim() === (patient.contact_number ?? '').trim() ? null : phoneError(form.contact_number));

  const save = async (evenIfDuplicate: boolean) => {
    const problems = { phone: checkPhone(), birth: birthError(form.date_of_birth) };
    setWrong(problems);
    if (problems.phone || problems.birth) return;
    setSaving(true); setError('');
    try {
      const changed = form.full_name !== patient.full_name || form.contact_number !== (patient.contact_number ?? '');
      if (!evenIfDuplicate && changed) {
        const found = await findDuplicate(form, patient.id);
        setDuplicate(found);
        if (found) { setSaving(false); return; }
      }
      await api(`/api/patients/${patient.id}`, { method: 'PUT', body: JSON.stringify(form) });
      if (photo) {
        const body = new FormData();
        body.append('photo', photo.file);
        const res = await fetch(`/api/patients/${patient.id}/profile-photo`, { method: 'POST', body });
        if (!res.ok) throw new Error((await res.json().catch(() => ({}))).error || 'The details were saved, but the photo was not.');
      }
      await onSaved();
    } catch (err) { setError((err as Error).message); setSaving(false); }
  };

  return (
    <form className="fade-in flex flex-col gap-4" onSubmit={e => { e.preventDefault(); save(false); }}>
      {error && <Notice tone="danger">{error}</Notice>}
      <div className="flex items-center gap-3">
        <Avatar name={form.full_name} src={photo?.preview ?? photoUrl(patient.profile_photo_path)} size="lg" />
        <label className={`${buttonClass('secondary', 'sm')} focus-within:outline-2 focus-within:outline-accent`}>
          <Upload aria-hidden /> {photo ? 'Change photo' : 'Upload photo'}
          <input type="file" accept="image/jpeg,image/png,image/webp" className="sr-only"
            onChange={e => { const file = e.target.files?.[0]; if (file) setPhoto({ file, preview: URL.createObjectURL(file) }); }} />
        </label>
        {photo && <span className="min-w-0 truncate text-12 text-text-muted">{photo.file.name}</span>}
      </div>
      <div className="grid gap-4 @sm:grid-cols-2">
        <Input label="Full name" required className="@sm:col-span-2" {...bind('full_name')} />
        <Input label="Date of birth" type="date" max={localDay()} error={wrong.birth} value={form.date_of_birth}
          onChange={e => { const dob = e.target.value; setForm(f => ({ ...f, date_of_birth: dob, age: dob ? String(calcAge(dob) ?? '') : f.age })); }} />
        <Input label="Age" type="number" min="0" hint={form.date_of_birth ? 'From the date of birth.' : undefined} disabled={!!form.date_of_birth} {...bind('age')} />
        <Select label="Sex" {...bind('gender')}>
          <option value="">Not stated</option>
          {withSaved(['Male', 'Female', 'Other'], patient.gender ?? '').map(o => <option key={o}>{o}</option>)}
        </Select>
        <Select label="Civil status" {...bind('civil_status')}>
          <option value="">Not stated</option>
          {withSaved(['Single', 'Married', 'Widowed', 'Separated'], patient.civil_status ?? '').map(o => <option key={o}>{o}</option>)}
        </Select>
        <Input label="Contact number" type="tel" hint={PHONE_HINT} error={wrong.phone} {...bind('contact_number')} onBlur={() => setWrong(w => ({ ...w, phone: checkPhone() }))} />
        <Input label="Occupation" {...bind('occupation')} />
        <Input label="Referred by" className="@sm:col-span-2" {...bind('referred_by')} />
        <Textarea label="Address" rows={2} className="@sm:col-span-2" {...bind('address')} />
      </div>
      {duplicate && (
        <Notice tone="warning" action={<Button size="sm" disabled={saving} onClick={() => save(true)}>Save anyway</Button>}>
          <strong className="font-semibold">Possible duplicate.</strong> {duplicate.full_name}
          {duplicate.contact_number && ` (${formatPhone(duplicate.contact_number)})`} has the same name or contact number. Check that this is a different person.
        </Notice>
      )}
      <div className="flex justify-end gap-2">
        <Button onClick={onCancel} disabled={saving}>Cancel</Button>
        <Button type="submit" variant="primary" disabled={saving}>{saving ? 'Saving…' : 'Save details'}</Button>
      </div>
    </form>
  );
}

export default function RecordOverview({ patient, history, consultations, age, canEdit, onSaved, onViewConsultations }: {
  patient: Patient;
  history: PatientMedicalHistory | null;
  consultations: SavedConsultation[];
  age: number | null;
  canEdit: boolean;
  onSaved: () => Promise<void>;
  onViewConsultations: () => void;
}) {
  const [editing, setEditing] = useState(false);
  const latest = consultations.find(c => readVitals(c.vitals, age).some(v => v.value));
  // Allergies have their own banner at the top of the record
  const problems = positiveFindings(history?.past_medical, PAST_MEDICAL_LABELS).filter(f => f.key !== 'allergies');
  const family = positiveFindings(history?.family_history, FAMILY_LABELS);
  const medicines = (history?.maintenance_medications_text ?? '').split(/[\n;,]+/).map(m => m.trim()).filter(Boolean);

  return (
    <div className="flex flex-col gap-6">
      <Section title="Latest vitals" aside={latest && <span className="text-12 text-text-muted">{formatDate(latest.date)}</span>}>
        {latest ? (
          <dl className="grid grid-cols-3 gap-2">
            {readVitals(latest.vitals, age).map(v => (
              <div key={v.label} className={`rounded-panel border px-3 py-2 ${v.flag ? 'border-danger-border bg-danger-bg' : 'border-border'}`}>
                <dt className={`text-12 ${v.flag ? 'text-danger-text' : 'text-text-muted'}`}>{v.label}{v.flag && ` · ${v.flag}`}</dt>
                <dd className={`text-15 font-semibold ${v.flag ? 'text-danger-text' : ''}`}>
                  {v.value || EMPTY} {v.value && <span className="text-11 font-normal">{v.unit}</span>}
                </dd>
              </div>
            ))}
          </dl>
        ) : <p className="text-13 text-text-muted">No vitals recorded yet.</p>}
      </Section>

      <Section title="Problems and medications">
        {problems.length || family.length || medicines.length ? (
          <ul className="flex flex-wrap gap-1.5 text-13">
            {problems.map(f => <li key={f.key} className="rounded-control border border-border px-2 py-1">{f.label}{f.notes && `: ${f.notes}`}</li>)}
            {family.map(f => <li key={`family-${f.key}`} className="rounded-control border border-border px-2 py-1 text-text-3">Family history: {f.notes || f.label}</li>)}
            {medicines.map((m, i) => <li key={i} className="rounded-control border border-transparent bg-muted-bg px-2 py-1 text-text-2">{m}</li>)}
          </ul>
        ) : <p className="text-13 text-text-muted">None reported.</p>}
      </Section>

      <Section title="Recent consultations"
        aside={consultations.length > 0 && <Button variant="ghost" size="sm" onClick={onViewConsultations}>View all</Button>}>
        {consultations.length ? (
          <ol className="pl-1">
            {consultations.slice(0, 3).map(c => (
              <TimelineItem key={c.id} record={c}>
                <div className="flex flex-wrap items-center gap-2"><span className="font-medium">{formatDate(c.date)}</span><ReviewPill record={c} /></div>
                <p className="mt-0.5 line-clamp-2 text-13 text-text-3">{c.assessment_plan || c.subjective_clinical_findings || 'No findings written yet.'}</p>
              </TimelineItem>
            ))}
          </ol>
        ) : <p className="text-13 text-text-muted">No consultations yet.</p>}
      </Section>

      <Section title="Details" aside={canEdit && !editing && <Button variant="ghost" size="sm" onClick={() => setEditing(true)}><Pencil /> Edit</Button>}>
        {editing && canEdit ? (
          <DetailsForm patient={patient} onCancel={() => askUnsaved(() => setEditing(false), 'details')} onSaved={async () => { await onSaved(); setEditing(false); }} />
        ) : (
          <dl className="grid grid-cols-2 gap-x-4 gap-y-3 text-13">
            {[
              ['Date of birth', formatDate(patient.date_of_birth)],
              ['Contact number', formatPhone(patient.contact_number)],
              ['Occupation', patient.occupation],
              ['Referred by', patient.referred_by],
              ['Address', patient.address],
            ].map(([label, value]) => (
              <div key={label} className={label === 'Address' ? 'col-span-2' : ''}>
                <dt className="text-12 text-text-muted">{label}</dt>
                <dd className="break-words text-text">{value || EMPTY}</dd>
              </div>
            ))}
          </dl>
        )}
      </Section>

      <Section title="Data privacy consent">
        <PatientConsent patient={patient} canEdit={canEdit} onSaved={onSaved} />
      </Section>
    </div>
  );
}
