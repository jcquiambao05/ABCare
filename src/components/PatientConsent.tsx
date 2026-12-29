import { useState } from 'react';
import { PenLine } from 'lucide-react';
import { toast } from '../hooks/useToast';
import { useUnsaved } from '../hooks/useUnsaved';
import { api } from '../lib/api';
import { formatDate, photoUrl } from '../lib/format';
import { askUnsaved } from '../lib/unsaved';
import type { Patient } from '../types/index';
import ESignatureCanvas from './ESignatureCanvas';
import { Button, Modal, Notice } from './ui';

export function ConsentText() {
  return (
    <div className="rounded-panel border border-border bg-bg p-4 text-text-2">
      <h3 className="mb-1 font-semibold text-text">Data privacy consent</h3>
      <p>By signing below, the patient consents to the collection, use, and storage of their personal and medical information by ABC Clinic for the purpose of providing healthcare services. This information will be kept confidential and will not be shared with third parties without explicit consent, except as required by law.</p>
    </div>
  );
}

function SignConsent({ patient, onClose, onSaved }: { patient: Patient; onClose: () => void; onSaved: () => Promise<void> }) {
  const [signature, setSignature] = useState<string | null>(null);
  const [drawn, setDrawn] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  useUnsaved('consent', drawn);

  const save = async () => {
    setSaving(true); setError('');
    try {
      await api(`/api/patients/${patient.id}/consent`, { method: 'POST', body: JSON.stringify({ signature_data_url: signature }) });
      toast.success('Consent saved.');
      onClose();
      await onSaved();
    } catch (err) { setError((err as Error).message); setSaving(false); }
  };

  return (
    <Modal title="Data privacy consent" description={patient.full_name} onClose={() => askUnsaved(onClose, 'consent')}
      footer={<>
        <Button onClick={() => askUnsaved(onClose, 'consent')} disabled={saving}>Cancel</Button>
        <Button variant="primary" onClick={save} disabled={!signature || saving}>{saving ? 'Saving…' : 'Save consent'}</Button>
      </>}>
      {error && <Notice tone="danger" className="mb-4">{error}</Notice>}
      <ConsentText />
      <p className="mb-2 mt-4 text-13 font-medium">Patient or guardian signature</p>
      <ESignatureCanvas onConfirm={setSignature} onReset={() => { setSignature(null); setDrawn(false); }} onDraw={() => setDrawn(true)} />
    </Modal>
  );
}

/** Shows the signed consent, or lets staff collect it */
export default function PatientConsent({ patient, canEdit, onSaved }: { patient: Patient; canEdit: boolean; onSaved: () => Promise<void> }) {
  const [open, setOpen] = useState(false);
  const image = photoUrl(patient.privacy_consent_signature_path);
  return (
    <div className="flex items-center justify-between gap-3">
      <p className="text-13 text-text-muted">{image ? `Signed ${formatDate(patient.privacy_consent_at)}` : 'Not signed yet.'}</p>
      {image ? <Button size="sm" onClick={() => setOpen(true)}>View signature</Button>
        : canEdit && <Button size="sm" onClick={() => setOpen(true)}><PenLine /> Collect signature</Button>}
      {open && (image ? (
        <Modal closeOnBackdrop title="Data privacy consent" description={`${patient.full_name}, signed ${formatDate(patient.privacy_consent_at)}`} onClose={() => setOpen(false)}>
          <ConsentText />
          <img src={image} alt="Signature of the patient or guardian" className="mt-4 w-full rounded-panel border border-border bg-white" />
        </Modal>
      ) : <SignConsent patient={patient} onClose={() => setOpen(false)} onSaved={onSaved} />)}
    </div>
  );
}
