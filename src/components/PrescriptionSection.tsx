import { useCallback, useEffect, useState } from 'react';
import { Copy, Pencil, Pill, Plus, Printer, Trash2 } from 'lucide-react';
import { toast } from '../hooks/useToast';
import { useChanged, useUnsaved } from '../hooks/useUnsaved';
import { api } from '../lib/api';
import { formatDate, localDay, photoUrl } from '../lib/format';
import { prescriptionHtml, type PrintedPatient } from '../lib/printPrescription';
import { printPage } from '../lib/printRecord';
import { askUnsaved } from '../lib/unsaved';
import type { Prescription } from '../types/index';
import { Button, ConfirmDialog, EmptyState, Input, KebabMenu, LoadError, Notice, RowsSkeleton } from './ui';

type Form = Record<'medication_name' | 'dosage' | 'instructions', string>;

const formOf = (rx: Prescription): Form => ({ medication_name: rx.medication_name ?? '', dosage: rx.dosage ?? '', instructions: rx.instructions ?? '' });
/** Older prescriptions also have a frequency and a duration. The form keeps them in the remarks. */
const copyOf = (rx: Prescription): Form => ({ ...formOf(rx), instructions: [rx.frequency, rx.duration, rx.instructions].filter(Boolean).join(', ') });

function PrescriptionForm({ title, initial, allergy, onSave, onCancel }: {
  title: string;
  initial?: Form;
  /** Recorded allergy notes. Empty when no details were written, null when there is no allergy. */
  allergy: string | null;
  onSave: (form: Form, allergyConfirmed: boolean) => Promise<void>;
  onCancel: () => void;
}) {
  const [form, setForm] = useState<Form>({
    medication_name: '', dosage: '', instructions: '', ...initial,
  });
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const [conflict, setConflict] = useState<string | null>(null);
  const [missing, setMissing] = useState<string | null>(null);
  const bind = (key: keyof Form) => ({ value: form[key], onChange: (e: { target: { value: string } }) => setForm(f => ({ ...f, [key]: e.target.value })) });

  useUnsaved('prescription', useChanged(form));

  const save = async (allergyConfirmed = false, missingConfirmed = allergyConfirmed) => {
    const trimmed = Object.fromEntries(Object.entries(form).map(([k, v]) => [k, v.trim()])) as Form;
    if (!trimmed.medication_name) { setError('Medicine name is required.'); return; }
    const blank = [!trimmed.dosage && 'quantity', !trimmed.instructions && 'remarks'].filter(Boolean).join(' and ');
    if (blank && !missingConfirmed) { setError(''); setMissing(blank); return; }
    setMissing(null);
    setSaving(true); setError('');
    try { await onSave(trimmed, allergyConfirmed); }
    catch (err) {
      if ((err as { data?: { allergy_conflict?: boolean } }).data?.allergy_conflict) setConflict((err as Error).message);
      else { setConflict(null); setError((err as Error).message); }
      setSaving(false);
    }
  };

  return (
    <form className="fade-in flex flex-col gap-4 rounded-card border border-accent p-4" onSubmit={e => { e.preventDefault(); save(); }}>
      <h3 className="text-15 font-semibold">{title}</h3>
      {error && <Notice tone="danger">{error}</Notice>}
      {allergy === null
        ? <p className="text-13 text-text-muted">No allergies are recorded for this patient.</p>
        : <Notice tone="warning">{allergy ? <>Recorded allergy: <strong>{allergy}</strong></> : 'This patient has allergies, but no details were written. Ask the patient.'}</Notice>}
      <div className="grid gap-4 @sm:grid-cols-2">
        <Input label="Medicine name" autoFocus placeholder="Amoxicillin 500mg" className="@sm:col-span-2" {...bind('medication_name')} />
        <Input label="Quantity" placeholder="30 capsules" {...bind('dosage')} />
        <Input label="Remarks" placeholder="Take after meals" {...bind('instructions')} />
      </div>
      <div className="flex justify-end gap-2">
        <Button onClick={onCancel} disabled={saving}>Cancel</Button>
        <Button type="submit" variant="primary" disabled={saving}>{saving ? 'Saving…' : 'Save prescription'}</Button>
      </div>
      {missing && (
        <ConfirmDialog title={`Save without ${missing}?`} message={`The ${missing} will be blank on the printed prescription.`} confirmLabel="Save anyway" cancelLabel="Go back"
          onCancel={() => setMissing(null)} onConfirm={() => save(false, true)} />
      )}
      {conflict && (
        <ConfirmDialog danger busy={saving} title="This patient may be allergic" confirmLabel="Prescribe anyway" cancelLabel="Go back"
          message={`${conflict}. If you continue, your confirmation is saved in the audit log.`}
          onCancel={() => setConflict(null)} onConfirm={() => save(true)} />
      )}
    </form>
  );
}

export default function PrescriptionSection({ patient, allergy, role }: { patient: PrintedPatient & { id: string }; allergy: string | null; role: string | null }) {
  const [prescriptions, setPrescriptions] = useState<Prescription[] | null>(null);
  const [failed, setFailed] = useState(false);
  const [adding, setAdding] = useState(false);
  const [copied, setCopied] = useState<Prescription | null>(null); // filled in the new prescription
  const [editing, setEditing] = useState<string | null>(null);
  const [deleting, setDeleting] = useState<Prescription | null>(null);
  const patientId = patient.id;
  const canEdit = role === 'admin';

  const load = useCallback(async () => {
    setFailed(false);
    try { setPrescriptions(await api(`/api/prescriptions/${patientId}`)); }
    catch { setFailed(true); }
  }, [patientId]);

  useEffect(() => { load(); }, [load]);

  const create = async (form: Form, allergy_confirmed: boolean) => {
    await api('/api/prescriptions', { method: 'POST', body: JSON.stringify({ patient_id: patientId, type: 'typed', ...form, allergy_confirmed }) });
    setAdding(false);
    toast.success('Prescription saved.');
    await load();
  };

  const update = async (id: string, form: Form, allergy_confirmed: boolean) => {
    await api(`/api/prescriptions/${id}`, { method: 'PUT', body: JSON.stringify({ ...form, allergy_confirmed }) });
    setEditing(null);
    toast.success('Prescription saved.');
    await load();
  };

  /** Prints every typed medicine written on the same day */
  const print = (rx: Prescription) => {
    const day = localDay(rx.created_at);
    const medicines = (prescriptions ?? []).filter(p => p.medication_name && localDay(p.created_at) === day).reverse(); // in the order written
    try {
      const page = api('/api/clinic-details').then(clinic => prescriptionHtml(patient, medicines, clinic));
      page.catch(err => toast.error(`The prescription was not printed: ${(err as Error).message}`));
      printPage(page);
    } catch (err) { toast.error((err as Error).message); }
  };

  const remove = async (rx: Prescription) => {
    setDeleting(null);
    try {
      await api(`/api/prescriptions/${rx.id}`, { method: 'DELETE' });
      toast.success('Prescription deleted.');
      await load();
    } catch (err) { toast.error(`The prescription was not deleted: ${(err as Error).message}`); }
  };

  const latest = prescriptions?.find(p => p.medication_name); // newest first

  return (
    <div className="flex flex-col gap-4">
      {!adding && (canEdit || latest) && (
        <div className="flex flex-wrap gap-2">
          {canEdit && <Button onClick={() => askUnsaved(() => { setEditing(null); setCopied(null); setAdding(true); }, 'prescription')}><Plus /> New prescription</Button>}
          {latest && <Button onClick={() => print(latest)}><Printer /> Print prescription{localDay(latest.created_at) !== localDay() && ` of ${formatDate(latest.created_at)}`}</Button>}
        </div>
      )}
      {adding && <PrescriptionForm key={copied?.id} title={copied ? 'Prescribe again' : 'New prescription'} initial={copied ? copyOf(copied) : undefined} allergy={allergy} onSave={create} onCancel={() => askUnsaved(() => setAdding(false), 'prescription')} />}
      {failed ? <LoadError what="prescriptions" onRetry={load} />
        : !prescriptions ? <RowsSkeleton rows={3} />
        : !prescriptions.length ? !adding && <EmptyState icon={Pill} title="No prescriptions yet" message={canEdit ? undefined : 'The doctor adds prescriptions here.'} />
        : (
          <ul>
            {prescriptions.map(rx => editing === rx.id ? (
              <li key={rx.id} className="py-3"><PrescriptionForm title="Edit prescription" initial={formOf(rx)} allergy={allergy} onSave={(form, confirmed) => update(rx.id, form, confirmed)} onCancel={() => askUnsaved(() => setEditing(null), 'prescription')} /></li>
            ) : (
              <li key={rx.id} className="flex items-start gap-3 border-b border-border-subtle py-3 last:border-b-0">
                <div className="min-w-0 flex-1">
                  <p className="font-medium">{rx.medication_name || (rx.photo_path ? 'Photo prescription' : '—')}</p>
                  <p className="text-13 text-text-3">{[rx.dosage, rx.frequency, rx.duration, rx.instructions].filter(Boolean).join(' · ') || 'No quantity or remarks'}</p>
                  {rx.photo_path && <a href={photoUrl(rx.photo_path)!} target="_blank" rel="noopener noreferrer" className="text-13 font-medium text-accent-text hover:underline">Open photo</a>}
                </div>
                <span className="shrink-0 pt-px text-12 text-text-muted">{formatDate(rx.created_at)}</span>
                {(canEdit || rx.medication_name) && (
                  <KebabMenu size="sm" label={`Actions for ${rx.medication_name || 'prescription'}`} items={[
                    ...(rx.medication_name ? [{ label: "Print this day's prescription", icon: Printer, onSelect: () => print(rx) }] : []),
                    ...(canEdit && rx.medication_name ? [{ label: 'Prescribe again', icon: Copy, onSelect: () => askUnsaved(() => { setEditing(null); setCopied(rx); setAdding(true); }, 'prescription') }] : []),
                    ...(canEdit ? [
                      { label: 'Edit', icon: Pencil, onSelect: () => askUnsaved(() => { setAdding(false); setEditing(rx.id); }, 'prescription') },
                      { label: 'Delete', icon: Trash2, danger: true, onSelect: () => setDeleting(rx) },
                    ] : []),
                  ]} />
                )}
              </li>
            ))}
          </ul>
        )}
      {deleting && (
        <ConfirmDialog danger title="Delete this prescription?" confirmLabel="Delete prescription" onCancel={() => setDeleting(null)} onConfirm={() => remove(deleting)}
          message={`${deleting.medication_name || 'The prescription'} will be deleted. This cannot be undone.`} />
      )}
    </div>
  );
}
