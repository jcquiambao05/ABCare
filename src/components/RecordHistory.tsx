import { useState } from 'react';
import { Pencil } from 'lucide-react';
import { useChanged, useUnsaved } from '../hooks/useUnsaved';
import { api } from '../lib/api';
import { photoUrl } from '../lib/format';
import { FAMILY_LABELS, PAST_MEDICAL_LABELS, positiveFindings, SOCIAL_LABELS } from '../lib/medical';
import { askUnsaved } from '../lib/unsaved';
import type { PatientMedicalHistory } from '../types/index';
import HistoryFields, { historyForm, type HistoryForm } from './HistoryFields';
import { Button, Notice } from './ui';

/** Shows what was reported. The full checklist appears only while editing. */
export default function RecordHistory({ patientId, history, canEdit, onSaved }: {
  patientId: string;
  history: PatientMedicalHistory | null;
  canEdit: boolean;
  onSaved: () => Promise<void>;
}) {
  const [draft, setDraft] = useState<HistoryForm | null>(null);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');

  useUnsaved('history', useChanged(draft));

  const save = async () => {
    setSaving(true); setError('');
    try {
      await api(`/api/patients/${patientId}/medical-history`, { method: 'POST', body: JSON.stringify(draft) });
      await onSaved();
      setDraft(null);
    } catch (err) { setError((err as Error).message); }
    finally { setSaving(false); }
  };

  if (draft && canEdit) return (
    <form className="fade-in flex flex-col gap-4" onSubmit={e => { e.preventDefault(); save(); }}>
      {error && <Notice tone="danger">{error}</Notice>}
      <HistoryFields value={draft} onChange={setDraft} />
      <div className="flex justify-end gap-2">
        <Button onClick={() => askUnsaved(() => { setDraft(null); setError(''); }, 'history')} disabled={saving}>Cancel</Button>
        <Button type="submit" variant="primary" disabled={saving}>{saving ? 'Saving…' : 'Save history'}</Button>
      </div>
    </form>
  );

  const groups = [
    { title: 'Past medical history', findings: positiveFindings(history?.past_medical, PAST_MEDICAL_LABELS), none: 'No other conditions reported' },
    { title: 'Personal and social history', findings: positiveFindings(history?.personal_social_history, SOCIAL_LABELS), none: 'Nothing else reported' },
    { title: 'Family history', findings: positiveFindings(history?.family_history, FAMILY_LABELS), none: 'No other conditions reported' },
  ];

  return (
    <div className="flex flex-col gap-6">
      {canEdit && <Button className="self-start" onClick={() => setDraft(historyForm(history))}><Pencil /> Edit history</Button>}
      <div className="grid gap-6 @2xl:grid-cols-2">
        {groups.map(g => (
          <section key={g.title}>
            <h3 className="mb-1 text-14 font-semibold">{g.title}</h3>
            <ul>
              {g.findings.map(f => (
                <li key={f.key} className="border-b border-border-subtle py-2">
                  <span className="font-medium">{f.label}</span>
                  {f.notes && <span className="block text-13 text-text-3">{f.notes}</span>}
                </li>
              ))}
            </ul>
            <p className="py-2 text-13 text-text-muted">{g.findings.length ? g.none : g.none.replace('other ', '').replace(' else', '')}</p>
          </section>
        ))}
        <section>
          <h3 className="mb-1 text-14 font-semibold">Maintenance medications</h3>
          <p className={`whitespace-pre-wrap ${history?.maintenance_medications_text ? 'text-text-2' : 'text-13 text-text-muted'}`}>{history?.maintenance_medications_text || 'None reported'}</p>
          {history?.maintenance_medications_image_path && (
            <a href={photoUrl(history.maintenance_medications_image_path)!} target="_blank" rel="noopener noreferrer" className="mt-2 inline-block">
              <img src={photoUrl(history.maintenance_medications_image_path)!} alt="Photo of the medications" className="max-h-40 rounded-panel border border-border object-contain" />
            </a>
          )}
        </section>
        <section>
          <h3 className="mb-1 text-14 font-semibold">Travel history</h3>
          <p className={`whitespace-pre-wrap ${history?.travel_history ? 'text-text-2' : 'text-13 text-text-muted'}`}>{history?.travel_history || 'None reported'}</p>
        </section>
      </div>
    </div>
  );
}
