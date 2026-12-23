import { useState } from 'react';
import { Bone, Brain, Eye, Heart, MessageSquare, Pill, Plus, Search, Stethoscope, Syringe, type LucideIcon } from 'lucide-react';
import { toast } from '../hooks/useToast';
import { useChanged, useUnsaved } from '../hooks/useUnsaved';
import { api } from '../lib/api';
import { askUnsaved } from '../lib/unsaved';
import ESignatureCanvas from './ESignatureCanvas';
import { Button, Input, Modal, Notice, Textarea } from './ui';

const TYPES: { id: string; label: string; icon: LucideIcon }[] = [
  { id: 'counseling', label: 'Counseling', icon: MessageSquare },
  { id: 'surgery', label: 'Surgery', icon: Stethoscope },
  { id: 'immunization', label: 'Immunization', icon: Pill },
  { id: 'injection', label: 'Injection', icon: Syringe },
  { id: 'checkup', label: 'Check-up', icon: Heart },
  { id: 'eye_exam', label: 'Eye Exam', icon: Eye },
  { id: 'xray', label: 'X-Ray', icon: Bone },
  { id: 'neuro', label: 'Neuro Consult', icon: Brain },
];

const STEPS = { select: 'Step 1 of 3 · Procedure', consent: 'Step 2 of 3 · Consent', sign: 'Step 3 of 3 · Signature' };

export default function ProcedureModal({ patientId, role, onClose, onSaved }: {
  patientId: string;
  role: string | null;
  onClose: () => void;
  onSaved: () => void;
}) {
  const [step, setStep] = useState<keyof typeof STEPS>('select');
  const [type, setType] = useState<string | null>(null);
  const [customName, setCustomName] = useState('');
  const [search, setSearch] = useState('');
  const [description, setDescription] = useState('');
  const [notes, setNotes] = useState('');
  const [signature, setSignature] = useState<string | null>(null);
  const [drawn, setDrawn] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');

  useUnsaved('procedure', useChanged([description, notes, drawn]));

  const query = search.trim();
  const shown = TYPES.filter(t => t.label.toLowerCase().includes(query.toLowerCase()));
  // Only the doctor may add a type that is not on the list
  const canAddCustom = (role === 'admin' || role === 'superadmin') && query !== '' && !TYPES.some(t => t.label.toLowerCase() === query.toLowerCase());
  const label = type === 'custom' ? customName : TYPES.find(t => t.id === type)?.label ?? '';

  const choose = (id: string, custom = '') => { setType(id); setCustomName(custom); setStep('consent'); };

  const save = async () => {
    if (!type || !signature) return;
    setSaving(true); setError('');
    try {
      await api('/api/procedures', {
        method: 'POST',
        body: JSON.stringify({
          patient_id: patientId,
          procedure_type: type,
          custom_type: type === 'custom' ? customName : undefined,
          description: description.trim() || undefined,
          consent_form_data: { notes },
          signature_data_url: signature,
        }),
      });
      onSaved();
      toast.success('Procedure saved.');
      onClose();
    } catch (err) { setError((err as Error).message); setSaving(false); }
  };

  const card = 'flex h-24 cursor-pointer flex-col items-center justify-center gap-2 rounded-panel border border-border p-2 text-center text-13 font-medium '
    + 'transition-colors duration-150 ease-out hover:border-accent hover:bg-accent-soft';

  return (
    <Modal title={step === 'select' ? 'New procedure' : label} description={STEPS[step]} onClose={() => askUnsaved(onClose, 'procedure')}
      footer={step === 'consent' ? <>
        <Button onClick={() => setStep('select')}>Back</Button>
        <Button variant="primary" onClick={() => setStep('sign')}>Continue to signature</Button>
      </> : step === 'sign' ? <>
        <Button onClick={() => { setSignature(null); setDrawn(false); setStep('consent'); }} disabled={saving}>Back</Button>
        <Button variant="primary" onClick={save} disabled={!signature || saving}>{saving ? 'Saving…' : 'Save procedure'}</Button>
      </> : undefined}>

      {step === 'select' && <>
        <div className="relative">
          <Search aria-hidden className="absolute left-3 top-1/2 z-10 size-4 -translate-y-1/2 text-text-muted" />
          <Input data-autofocus aria-label="Search procedures" placeholder="Search procedures" value={search} inputClassName="pl-9" onChange={e => setSearch(e.target.value)} />
        </div>
        <div className="mt-4 grid grid-cols-2 gap-3 sm:grid-cols-4">
          {shown.map(t => (
            <button key={t.id} type="button" onClick={() => choose(t.id)} className={card}>
              <t.icon aria-hidden className="size-[18px] text-text-muted" /> {t.label}
            </button>
          ))}
          {canAddCustom && (
            <button type="button" onClick={() => choose('custom', query)} className={`${card} border-dashed`}>
              <Plus aria-hidden className="size-[18px] shrink-0 text-text-muted" /> <span className="line-clamp-2 break-words">Add "{query}"</span>
            </button>
          )}
        </div>
        {!shown.length && !canAddCustom && <p role="status" className="py-6 text-center text-13 text-text-muted">No procedures found.</p>}
        {(role === 'admin' || role === 'superadmin') && !query && <p className="mt-3 text-12 text-text-muted">Not on the list? Type its name to add it.</p>}
      </>}

      {step === 'consent' && (
        <div className="flex flex-col gap-4">
          <Textarea label="Description (optional)" rows={2} value={description} onChange={e => setDescription(e.target.value)} />
          <div className="rounded-panel border border-border bg-bg p-4 text-14 text-text-2">
            <h3 className="mb-1 font-semibold text-text">{label}: informed consent</h3>
            <p>I hereby give my informed consent to undergo the <strong className="font-semibold">{label}</strong> procedure. I have been fully informed of the nature, risks, benefits, and alternatives of this procedure and voluntarily agree to proceed.</p>
            {type === 'immunization' && <>
              <h4 className="mb-1 mt-3 font-semibold text-text">Immunization consent</h4>
              <p>I consent to the administration of the recommended vaccine(s) and acknowledge that I have been informed of potential side effects and contraindications.</p>
            </>}
            {type === 'surgery' && <>
              <h4 className="mb-1 mt-3 font-semibold text-text">Surgical consent</h4>
              <p>I understand that surgery involves inherent risks including anesthesia complications, infection, and unexpected outcomes. I consent to the procedure and any necessary modifications during surgery.</p>
            </>}
          </div>
          <Textarea label="Additional notes (optional)" rows={2} value={notes} onChange={e => setNotes(e.target.value)} />
        </div>
      )}

      {step === 'sign' && (
        <div className="flex flex-col gap-3">
          {error && <Notice tone="danger">{error}</Notice>}
          <p className="text-13 font-medium">Patient or guardian signature</p>
          <ESignatureCanvas onConfirm={setSignature} onReset={() => { setSignature(null); setDrawn(false); }} onDraw={() => setDrawn(true)} />
        </div>
      )}
    </Modal>
  );
}
