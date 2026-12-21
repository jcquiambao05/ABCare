import { useCallback, useEffect, useState } from 'react';
import { Pencil, Pill, Plus, Trash2 } from 'lucide-react';
import { toast } from '../hooks/useToast';
import { api } from '../lib/api';
import { formatDate, photoUrl } from '../lib/format';
import type { Prescription } from '../types/index';
import { Button, ConfirmDialog, EmptyState, Input, KebabMenu, LoadError, Notice, RowsSkeleton } from './ui';

type Form = Record<'medication_name' | 'dosage' | 'instructions', string>;

function PrescriptionForm({ initial, onSave, onCancel }: { initial?: Prescription; onSave: (form: Form) => Promise<void>; onCancel: () => void }) {
  const [form, setForm] = useState<Form>({
    medication_name: initial?.medication_name ?? '', dosage: initial?.dosage ?? '', instructions: initial?.instructions ?? '',
  });
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const bind = (key: keyof Form) => ({ value: form[key], onChange: (e: { target: { value: string } }) => setForm(f => ({ ...f, [key]: e.target.value })) });

  const save = async () => {
    const trimmed = Object.fromEntries(Object.entries(form).map(([k, v]) => [k, v.trim()])) as Form;
    if (!trimmed.medication_name) { setError('Medicine name is required.'); return; }
    setSaving(true); setError('');
    try { await onSave(trimmed); }
    catch (err) { setError((err as Error).message); setSaving(false); }
  };

  return (
    <form className="fade-in flex flex-col gap-4 rounded-card border border-accent p-4" onSubmit={e => { e.preventDefault(); save(); }}>
      <h3 className="text-15 font-semibold">{initial ? 'Edit prescription' : 'New prescription'}</h3>
      {error && <Notice tone="danger">{error}</Notice>}
      <div className="grid gap-4 @sm:grid-cols-2">
        <Input label="Medicine name" autoFocus placeholder="Amoxicillin 500mg" className="@sm:col-span-2" {...bind('medication_name')} />
        <Input label="Quantity" placeholder="30 capsules" {...bind('dosage')} />
        <Input label="Remarks" placeholder="Take after meals" {...bind('instructions')} />
      </div>
      <div className="flex justify-end gap-2">
        <Button onClick={onCancel} disabled={saving}>Cancel</Button>
        <Button type="submit" variant="primary" disabled={saving}>{saving ? 'Saving…' : 'Save prescription'}</Button>
      </div>
    </form>
  );
}

export default function PrescriptionSection({ patientId, token, role }: { patientId: string; token: string; role: string | null }) {
  const [prescriptions, setPrescriptions] = useState<Prescription[] | null>(null);
  const [failed, setFailed] = useState(false);
  const [adding, setAdding] = useState(false);
  const [editing, setEditing] = useState<string | null>(null);
  const [deleting, setDeleting] = useState<Prescription | null>(null);
  const canEdit = role === 'admin' || role === 'superadmin';

  const load = useCallback(async () => {
    setFailed(false);
    try { setPrescriptions(await api(`/api/prescriptions/${patientId}`, {}, token)); }
    catch { setFailed(true); }
  }, [patientId, token]);

  useEffect(() => { load(); }, [load]);

  const create = async (form: Form) => {
    await api('/api/prescriptions', { method: 'POST', body: JSON.stringify({ patient_id: patientId, type: 'typed', ...form }) }, token);
    setAdding(false);
    toast.success('Prescription saved.');
    await load();
  };

  const update = async (id: string, form: Form) => {
    await api(`/api/prescriptions/${id}`, { method: 'PUT', body: JSON.stringify(form) }, token);
    setEditing(null);
    toast.success('Prescription saved.');
    await load();
  };

  const remove = async (rx: Prescription) => {
    setDeleting(null);
    try {
      await api(`/api/prescriptions/${rx.id}`, { method: 'DELETE' }, token);
      toast.success('Prescription deleted.');
      await load();
    } catch (err) { toast.error(`The prescription was not deleted: ${(err as Error).message}`); }
  };

  return (
    <div className="flex flex-col gap-4">
      {canEdit && !adding && <Button className="self-start" onClick={() => { setEditing(null); setAdding(true); }}><Plus /> New prescription</Button>}
      {adding && <PrescriptionForm onSave={create} onCancel={() => setAdding(false)} />}
      {failed ? <LoadError what="prescriptions" onRetry={load} />
        : !prescriptions ? <RowsSkeleton rows={3} />
        : !prescriptions.length ? !adding && <EmptyState icon={Pill} title="No prescriptions yet" message={canEdit ? undefined : 'The doctor adds prescriptions here.'} />
        : (
          <ul>
            {prescriptions.map(rx => editing === rx.id ? (
              <li key={rx.id} className="py-3"><PrescriptionForm initial={rx} onSave={form => update(rx.id, form)} onCancel={() => setEditing(null)} /></li>
            ) : (
              <li key={rx.id} className="flex items-start gap-3 border-b border-border-subtle py-3 last:border-b-0">
                <div className="min-w-0 flex-1">
                  <p className="font-medium">{rx.medication_name || (rx.photo_path ? 'Photo prescription' : '—')}</p>
                  <p className="text-13 text-text-3">{[rx.dosage, rx.frequency, rx.duration, rx.instructions].filter(Boolean).join(' · ') || 'No quantity or remarks'}</p>
                  {rx.photo_path && <a href={photoUrl(rx.photo_path)!} target="_blank" rel="noopener noreferrer" className="text-13 font-medium text-accent-text hover:underline">Open photo</a>}
                </div>
                <span className="shrink-0 pt-px text-12 text-text-muted">{formatDate(rx.created_at)}</span>
                {canEdit && (
                  <KebabMenu size="sm" label={`Actions for ${rx.medication_name || 'prescription'}`} items={[
                    { label: 'Edit', icon: Pencil, onSelect: () => { setAdding(false); setEditing(rx.id); } },
                    { label: 'Delete', icon: Trash2, danger: true, onSelect: () => setDeleting(rx) },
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
