import { useState, type ReactNode } from 'react';
import { CheckCircle2, Pencil, Plus, Stethoscope, Trash2 } from 'lucide-react';
import { toast } from '../hooks/useToast';
import { useUnsaved } from '../hooks/useUnsaved';
import { api } from '../lib/api';
import { formatDate } from '../lib/format';
import { readVitals } from '../lib/medical';
import { askUnsaved } from '../lib/unsaved';
import ConsultationForm, { type ConsultationDraft, type SavedConsultation } from './ConsultationForm';
import { TOOLTIPS } from './Tooltip';
import { Button, ConfirmDialog, EmptyState, KebabMenu, StatusPill, Textarea } from './ui';

export function ReviewPill({ record }: { record: SavedConsultation }) {
  return record.reviewed ? <StatusPill tone="success">Reviewed</StatusPill> : <StatusPill tone="warning">Pending review</StatusPill>;
}

/** Vertical line with one dot per record */
export function TimelineItem({ record, children }: { record: SavedConsultation; children: ReactNode }) {
  return (
    <li className="relative border-l border-border pb-5 pl-5 last:pb-0">
      <span aria-hidden className={`absolute -left-[5px] top-1.5 size-[9px] rounded-full ring-4 ring-surface ${record.reviewed ? 'bg-success-dot' : 'bg-warning-dot'}`} />
      {children}
    </li>
  );
}

/** Doctor only. Saves when the field loses focus. */
function DoctorNotes({ record }: { record: SavedConsultation }) {
  const [saved, setSaved] = useState(record.doctor_notes ?? '');
  const [status, setStatus] = useState('');
  const [text, setText] = useState(saved);
  const [saving, setSaving] = useState(false);
  useUnsaved('notes', text !== saved && !saving);
  return (
    <Textarea label="Doctor notes" rows={2} defaultValue={saved} className="mt-3"
      hint={status || TOOLTIPS.doctorNotes}
      onChange={e => setText(e.target.value)}
      onBlur={async e => {
        const notes = e.target.value;
        if (notes === saved) return;
        setSaving(true);
        try {
          await api(`/api/consultation-records/${record.id}/doctor-notes`, { method: 'PATCH', body: JSON.stringify({ doctor_notes: notes }) });
          setSaved(notes);
          setStatus('Notes saved.');
        } catch (err) {
          setStatus('Notes not saved. Click the field, then outside it, to try again.');
          toast.error(`Doctor notes were not saved: ${(err as Error).message}`);
        } finally { setSaving(false); }
      }} />
  );
}

export default function ConsultationTimeline({ records, patientId, age, role, adding, onAddingChange, onRefresh }: {
  /** Newest first, as the server sends them */
  records: SavedConsultation[];
  patientId: string;
  age: number | null;
  role: string | null;
  adding: boolean;
  onAddingChange: (adding: boolean) => void;
  onRefresh: () => Promise<void> | void;
}) {
  const [editing, setEditing] = useState<string | null>(null);
  const [deleting, setDeleting] = useState<SavedConsultation | null>(null);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const isStaff = role === 'staff';

  const send = async (path: string, method: string, body: unknown, done: string): Promise<boolean> => {
    setSaving(true); setError('');
    try {
      await api(path, { method, body: JSON.stringify(body) });
      await onRefresh();
      toast.success(done);
      return true;
    } catch (err) {
      setError((err as Error).message);
      toast.error((err as Error).message);
      return false;
    } finally { setSaving(false); }
  };

  const create = async (draft: ConsultationDraft) => {
    if (await send('/api/consultation-records', 'POST', { patient_id: patientId, ...draft }, 'Consultation saved.')) onAddingChange(false);
  };

  const markReviewed = (record: SavedConsultation) => send(`/api/consultation-records/${record.id}/mark`, 'PUT', {}, 'Consultation marked as reviewed.');

  const update = async (record: SavedConsultation, draft: ConsultationDraft) => {
    const { subjective_clinical_findings, assessment_plan, vitals } = draft;
    const body = { subjective_clinical_findings, assessment_plan, reviewer_notes: record.reviewer_notes || '', vitals: vitals ?? {} }; // {} clears the saved vitals
    if (await send(`/api/consultation-records/${record.id}/save`, 'PUT', body, 'Consultation saved.')) setEditing(null);
  };

  return (
    <div className="flex flex-col gap-4">
      {isStaff && !adding && (
        <Button className="self-start" onClick={() => askUnsaved(() => { setError(''); setEditing(null); onAddingChange(true); }, 'consultation')}><Plus /> New consultation</Button>
      )}
      {adding && isStaff && <ConsultationForm saving={saving} error={error} onSave={create} onCancel={() => askUnsaved(() => onAddingChange(false), 'consultation')} />}

      {!records.length && !adding && (
        <EmptyState icon={Stethoscope} title="No consultations yet" message={isStaff ? 'Save the first one with New consultation.' : undefined} />
      )}

      <ol>
        {records.map(r => editing === r.id ? (
          <li key={r.id} className="pb-5">
            <ConsultationForm record={r} saving={saving} error={error} onSave={draft => update(r, draft)} onCancel={() => askUnsaved(() => setEditing(null), 'consultation')} />
          </li>
        ) : (
          <TimelineItem key={r.id} record={r}>
            <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
              <h3 className="text-14 font-semibold">{formatDate(r.date)}</h3>
              <ReviewPill record={r} />
              {r.reviewed && r.marked_at && <span className="text-12 text-text-muted">{formatDate(r.marked_at)}</span>}
              {role === 'admin' && !r.reviewed && (
                <Button size="sm" className="ml-auto" disabled={saving} onClick={() => markReviewed(r)}><CheckCircle2 /> Mark reviewed</Button>
              )}
              {isStaff && (
                <KebabMenu className="ml-auto" size="sm" label={`Actions for the consultation of ${formatDate(r.date)}`} items={[
                  { label: 'Edit', icon: Pencil, onSelect: () => askUnsaved(() => { setError(''); onAddingChange(false); setEditing(r.id); }, 'consultation') },
                  ...(r.reviewed ? [] : [{
                    label: 'Mark reviewed', icon: CheckCircle2, disabled: saving,
                    onSelect: () => { markReviewed(r); },
                  }]),
                  { label: 'Delete', icon: Trash2, danger: true, onSelect: () => setDeleting(r) },
                ]} />
              )}
            </div>
            <dl className="mt-2 grid gap-3 @2xl:grid-cols-2">
              {[['Subjective and clinical findings', r.subjective_clinical_findings], ['Assessment and plan', r.assessment_plan]].map(([label, value]) => (
                <div key={label}>
                  <dt className="text-12 text-text-muted">{label}</dt>
                  <dd className="whitespace-pre-wrap break-words text-text-2">{value || '—'}</dd>
                </div>
              ))}
            </dl>
            {r.vitals && (
              <p className="mt-2 flex flex-wrap gap-x-4 gap-y-1 text-13">
                {readVitals(r.vitals, age).filter(v => v.value).map(v => (
                  <span key={v.label} className={v.flag ? 'font-medium text-danger-text' : 'text-text-2'}>
                    <span className={v.flag ? '' : 'text-text-muted'}>{v.label}</span> {v.value} {v.unit}{v.flag && ` (${v.flag.toLowerCase()})`}
                  </span>
                ))}
              </p>
            )}
            {role === 'admin' && <DoctorNotes record={r} />}
          </TimelineItem>
        ))}
      </ol>

      {deleting && (
        <ConfirmDialog danger busy={saving} title="Delete this consultation?" confirmLabel="Delete consultation"
          message={`The consultation of ${formatDate(deleting.date)} will be deleted. This cannot be undone.`}
          onCancel={() => setDeleting(null)}
          onConfirm={async () => { await send(`/api/consultation-records/${deleting.id}`, 'DELETE', {}, 'Consultation deleted.'); setDeleting(null); }} />
      )}
    </div>
  );
}
