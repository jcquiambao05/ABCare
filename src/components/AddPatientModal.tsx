import { useState } from 'react';
import { Camera, Upload } from 'lucide-react';
import { toast } from '../hooks/useToast';
import { useChanged, useUnsaved } from '../hooks/useUnsaved';
import { api } from '../lib/api';
import { askUnsaved } from '../lib/unsaved';
import { calcAge, formatPhone, localDay } from '../lib/format';
import type { Patient } from '../types/index';
import ESignatureCanvas from './ESignatureCanvas';
import HistoryFields, { historyForm } from './HistoryFields';
import { Avatar, Button, buttonClass, Input, Modal, Notice, Select, Tabs } from './ui';

type Tab = 'general' | 'history' | 'consent';

const EMPTY_FORM = { full_name: '', age: '', gender: '', date_of_birth: '', civil_status: '', address: '', contact_number: '', occupation: '', referred_by: '' };
const digits = (value: string | null | undefined) => (value ?? '').replace(/\D/g, '');

export default function AddPatientModal({ onClose, onSaved, onOpenExisting, initialName = '' }: {
  onClose: () => void;
  onSaved: (patient: Patient) => Promise<void> | void;
  /** Opens the record that already exists, in place of this form */
  onOpenExisting: (patient: Patient) => void;
  initialName?: string;
}) {
  const [tab, setTab] = useState<Tab>('general');
  const [form, setForm] = useState({ ...EMPTY_FORM, full_name: initialName });
  const [history, setHistory] = useState(() => historyForm());
  const [photo, setPhoto] = useState<{ file: File; preview: string } | null>(null);
  const [medicationPhoto, setMedicationPhoto] = useState<File | null>(null);
  /** 'unconfirmed' after drawing, the image after Confirm signature */
  const [signature, setSignature] = useState<string | null>(null);
  const [duplicate, setDuplicate] = useState<Patient | null>(null);
  const [nameError, setNameError] = useState('');
  const [error, setError] = useState('');
  const [saving, setSaving] = useState(false);

  const bind = (key: keyof typeof EMPTY_FORM) => ({
    value: form[key],
    onChange: (e: { target: { value: string } }) => setForm(f => ({ ...f, [key]: e.target.value })),
  });

  useUnsaved('patient', useChanged([form, history, photo?.preview, medicationPhoto?.name, signature]));
  const close = () => askUnsaved(onClose, 'patient');

  // Same full name, or same contact number
  const findDuplicate = async (): Promise<Patient | null> => {
    const name = form.full_name.trim().toLowerCase();
    if (name.length < 3) return null;
    try {
      const patients: Patient[] = await api('/api/patients');
      return patients.find(p => p.full_name.toLowerCase() === name
        || (digits(form.contact_number) !== '' && digits(p.contact_number) === digits(form.contact_number))) ?? null;
    } catch { return null; } // the check is a help, it must not block saving
  };

  const upload = async (path: string, field: string, file: File) => {
    const body = new FormData();
    body.append(field, file);
    const res = await fetch(path, { method: 'POST', body });
    if (!res.ok) toast.warn(`${file.name} was not uploaded. Add it again from the patient record.`);
  };

  const save = async (evenIfDuplicate: boolean) => {
    if (!form.full_name.trim()) { setNameError('Patient name is required.'); setTab('general'); return; }
    if (signature === 'unconfirmed') { setError('The signature is not confirmed. Click Confirm signature, or Clear to continue without it.'); setTab('consent'); return; }
    setSaving(true); setError('');
    try {
      if (!evenIfDuplicate) {
        const found = await findDuplicate();
        setDuplicate(found);
        if (found) { setSaving(false); return; }
      }
      const patient: Patient = await api('/api/patients', { method: 'POST', body: JSON.stringify({ ...form, age: form.age ? parseInt(form.age) : null, signature_data_url: signature }) });
      if (photo) await upload(`/api/patients/${patient.id}/profile-photo`, 'photo', photo.file);
      await api(`/api/patients/${patient.id}/medical-history`, { method: 'POST', body: JSON.stringify(history) });
      if (medicationPhoto) await upload(`/api/patients/${patient.id}/medical-history/image`, 'image', medicationPhoto);
      // The uploads are done, so the list shows the photo at once
      await onSaved(patient);
      toast.success('Patient added.');
      onClose();
    } catch (err) { setError((err as Error).message); setSaving(false); }
  };

  return (
    <Modal size="lg" title="New patient" onClose={close}
      footer={<>
        <Button onClick={close} disabled={saving}>Cancel</Button>
        <Button variant="primary" disabled={saving} onClick={() => save(false)}>{saving ? 'Saving…' : 'Add patient'}</Button>
      </>}>
      <Tabs variant="underline" label="New patient sections" value={tab} onChange={setTab} className="mb-4"
        items={[{ id: 'general', label: 'General data' }, { id: 'history', label: 'Medical history' }, { id: 'consent', label: 'Consent' }]} />
      <div className="@container flex flex-col gap-4">
        {error && <Notice tone="danger">{error}</Notice>}
        {duplicate && (
          <Notice tone="warning" action={<span className="flex flex-wrap gap-2"><Button size="sm" disabled={saving} onClick={() => askUnsaved(() => { onClose(); onOpenExisting(duplicate); })}>Open existing record</Button><Button size="sm" disabled={saving} onClick={() => save(true)}>Save anyway</Button></span>}>
            <strong className="font-semibold">Possible duplicate.</strong> {duplicate.full_name}
            {duplicate.contact_number && ` (${formatPhone(duplicate.contact_number)})`} already has a record. Check that this is a different person.
          </Notice>
        )}

        {tab === 'general' && <>
          <div className="flex items-center gap-3">
            <Avatar name={form.full_name} src={photo?.preview} size="lg" />
            <label className={`${buttonClass('secondary', 'sm')} focus-within:outline-2 focus-within:outline-accent`}>
              <Upload aria-hidden /> {photo ? 'Change photo' : 'Upload photo'}
              <input type="file" accept="image/jpeg,image/png,image/webp" className="sr-only"
                onChange={e => { const file = e.target.files?.[0]; if (file) setPhoto({ file, preview: URL.createObjectURL(file) }); }} />
            </label>
            <span className="min-w-0 truncate text-12 text-text-muted">{photo?.file.name ?? 'Optional'}</span>
          </div>
          <div className="grid gap-4 @md:grid-cols-2">
            <Input data-autofocus label="Patient name" placeholder="Dela Cruz, Juan Santos" className="@md:col-span-2" error={nameError} {...bind('full_name')}
              hint="Surname first, then a comma. The surname decides the cabinet."
              onBlur={async () => { setNameError(form.full_name.trim() ? '' : 'Patient name is required.'); setDuplicate(await findDuplicate()); }} />
            <Input label="Date of birth" type="date" max={localDay()} value={form.date_of_birth}
              onChange={e => { const dob = e.target.value; setForm(f => ({ ...f, date_of_birth: dob, age: String(calcAge(dob) ?? '') })); }} />
            <Input label="Age" type="number" min="0" hint="Fills in from the date of birth." {...bind('age')} />
            <Select label="Sex" {...bind('gender')}><option value="">Not stated</option><option>Male</option><option>Female</option><option>Other</option></Select>
            <Select label="Civil status" {...bind('civil_status')}><option value="">Not stated</option><option>Single</option><option>Married</option><option>Widowed</option><option>Separated</option></Select>
            <Input label="Contact number" type="tel" {...bind('contact_number')} onBlur={async () => setDuplicate(await findDuplicate())} />
            <Input label="Occupation" {...bind('occupation')} />
            <Input label="Address" className="@md:col-span-2" {...bind('address')} />
            <Input label="Referred by" className="@md:col-span-2" {...bind('referred_by')} />
          </div>
        </>}

        {tab === 'history' && (
          <HistoryFields value={history} onChange={setHistory} medicationExtra={
            <label className={`${buttonClass('secondary', 'sm')} mt-2 focus-within:outline-2 focus-within:outline-accent`}>
              <Camera aria-hidden /> <span className="max-w-[220px] truncate">{medicationPhoto?.name ?? 'Attach a photo'}</span>
              <input type="file" accept="image/jpeg,image/png,image/webp" className="sr-only" onChange={e => setMedicationPhoto(e.target.files?.[0] ?? null)} />
            </label>
          } />
        )}

        {/* Stays in the page while hidden, so the signature is not lost */}
        <div hidden={tab !== 'consent'}>
          <div className="rounded-panel border border-border bg-bg p-4 text-text-2">
            <h3 className="mb-1 font-semibold text-text">Data privacy consent</h3>
            <p>By signing below, the patient consents to the collection, use, and storage of their personal and medical information by ABC Clinic for the purpose of providing healthcare services. This information will be kept confidential and will not be shared with third parties without explicit consent, except as required by law.</p>
          </div>
          <p className="mb-2 mt-4 text-13 font-medium">Patient or guardian signature (optional)</p>
          <ESignatureCanvas onConfirm={image => { setSignature(image); setError(''); }} onReset={() => { setSignature(null); setError(''); }} onDraw={() => setSignature('unconfirmed')} />
        </div>
      </div>
    </Modal>
  );
}
