import { useCallback, useEffect, useState, type ReactNode } from 'react';
import { AlertTriangle, Archive, CalendarPlus, CheckCircle2, ClipboardList, ListPlus, Maximize2, Minimize2, Plus, Printer, ShieldCheck, ShieldOff, Stethoscope, X } from 'lucide-react';
import { toast } from '../hooks/useToast';
import { api } from '../lib/api';
import { ageOf, formatDate, photoUrl } from '../lib/format';
import { PAST_MEDICAL_LABELS, positiveFindings } from '../lib/medical';
import { patientRecordHtml, printPage, procedureName, type PrintOptions } from '../lib/printRecord';
import { askUnsaved } from '../lib/unsaved';
import type { ChartImage, Patient, PatientMedicalHistory, Procedure } from '../types/index';
import AppointmentModal from './AppointmentModal';
import type { SavedConsultation } from './ConsultationForm';
import ConsultationTimeline from './ConsultationTimeline';
import PrescriptionSection from './PrescriptionSection';
import PrintOptionsModal from './PrintOptionsModal';
import ProcedureModal from './ProcedureModal';
import RecordFiles from './RecordFiles';
import RecordHistory from './RecordHistory';
import RecordOverview from './RecordOverview';
import VitalsTrend from './VitalsTrend';
import { Avatar, Button, ConfirmDialog, EmptyState, IconButton, KebabMenu, LoadError, RowsSkeleton, StatusPill, Tabs, type MenuItem, type TabItem } from './ui';

type PatientRecord = Patient & { medical_history: PatientMedicalHistory | null; consultation_records: SavedConsultation[] };
type Tab = 'overview' | 'history' | 'consults' | 'procedures' | 'rx' | 'files';

interface Props {
  patient: Pick<Patient, 'id' | 'full_name'> & Partial<Patient>;
  role: string | null;
  onClose: () => void;
  onRefresh: () => void;
  /** Leave out where the panel cannot grow */
  onToggleExpand?: () => void;
  isExpanded?: boolean;
}

/** One patient's record. Give it key={patient.id}, so nothing typed for one patient stays for the next. */
export default function DetailPanel({ patient, role, onClose, onRefresh, isExpanded = false, onToggleExpand }: Props) {
  const [record, setRecord] = useState<PatientRecord | null>(null);
  const [files, setFiles] = useState<ChartImage[]>([]);
  const [procedures, setProcedures] = useState<Procedure[]>([]);
  const [failed, setFailed] = useState(false);
  const [tab, setTab] = useState<Tab>('overview');
  // Tabs already opened stay in the page while hidden, so a half-filled form is not lost
  const [opened, setOpened] = useState<Tab[]>(['overview']);
  const [addingConsultation, setAddingConsultation] = useState(false);
  const [dialog, setDialog] = useState<'procedure' | 'print' | 'archive' | 'book' | 'unverify' | null>(null);
  const [busy, setBusy] = useState(false);

  const loadData = useCallback(async () => {
    try {
      const [data, images, procs] = await Promise.all([
        api(`/api/patients/${patient.id}`),
        api(`/api/patients/${patient.id}/chart-images`),
        api(`/api/procedures/${patient.id}`),
      ]);
      setRecord(data);
      setFiles(images);
      setProcedures(procs);
      setFailed(false);
    } catch {
      setFailed(true);
      toast.error('Could not load the patient record.');
    }
  }, [patient.id]);

  useEffect(() => { loadData(); }, [loadData]);

  const openTab = (next: Tab) => { setTab(next); setOpened(o => (o.includes(next) ? o : [...o, next])); };
  const refreshAll = async () => { await loadData(); onRefresh(); };

  const shown = record ?? patient;
  const age = ageOf(shown);
  const consultations = record?.consultation_records ?? [];
  const allergy = positiveFindings(record?.medical_history?.past_medical, PAST_MEDICAL_LABELS).find(f => f.key === 'allergies');
  const isStaff = role === 'staff';
  const canAct = isStaff || role === 'admin'; // Super Admin has a read-only view

  const toggleVerified = async () => {
    setBusy(true);
    try {
      const result = await api(`/api/patients/${patient.id}/verify`, { method: 'PATCH' });
      await refreshAll();
      toast.success(result.verified ? 'Patient marked as verified.' : 'Verification removed.');
    } catch (err) { toast.error((err as Error).message); }
    finally { setBusy(false); setDialog(null); }
  };

  const addToQueue = async () => {
    try {
      await api('/api/queue', { method: 'POST', body: JSON.stringify({ patient_id: patient.id }) });
      toast.success(`${patient.full_name} was added to the queue.`);
      onRefresh();
    } catch (err) { toast.error((err as Error).message); }
  };

  const archive = async () => {
    setBusy(true);
    try {
      await api(`/api/patients/${patient.id}`, { method: 'DELETE' });
      toast.success(`${patient.full_name} was archived.`);
      onRefresh();
      onClose();
    } catch (err) { toast.error((err as Error).message); setBusy(false); setDialog(null); }
  };

  const print = (options: PrintOptions) => {
    setDialog(null);
    if (!record) return;
    const page = async () => {
      const prescriptions = options.sections.prescriptions ? await api(`/api/prescriptions/${patient.id}`) : [];
      return patientRecordHtml({ patient: record, history: record.medical_history, consultations, procedures, prescriptions }, options);
    };
    try {
      const html = page();
      html.catch(err => toast.error(`The record was not printed: ${(err as Error).message}`));
      printPage(html);
    } catch (err) { toast.error((err as Error).message); }
  };

  const menu: MenuItem[] = [
    ...(isStaff ? [{ label: 'Add to queue', icon: ListPlus, onSelect: () => { addToQueue(); } }] : []),
    { label: 'Print', icon: Printer, disabled: !record, onSelect: () => setDialog('print') },
    ...(role === 'admin' && record?.verified_by_doctor ? [{ label: 'Remove verification', icon: ShieldOff, onSelect: () => setDialog('unverify') }] : []),
    // The server lets staff archive, not the doctor
    ...(isStaff ? [{ label: 'Archive', icon: Archive, danger: true, onSelect: () => setDialog('archive') }] : []),
  ];

  const tabs: TabItem<Tab>[] = [
    { id: 'overview', label: 'Overview' },
    { id: 'history', label: 'History' },
    { id: 'consults', label: 'Consults', count: record ? consultations.length : undefined },
    { id: 'procedures', label: 'Procedures' },
    { id: 'rx', label: 'Prescriptions' },
    { id: 'files', label: 'Files' },
  ];

  const content: Record<Tab, () => ReactNode> = {
    overview: () => (
      <RecordOverview patient={record!} history={record!.medical_history} consultations={consultations} age={age}
        canEdit={isStaff} onSaved={refreshAll} onViewConsultations={() => openTab('consults')} />
    ),
    history: () => <RecordHistory patientId={patient.id} history={record!.medical_history} canEdit={isStaff} onSaved={loadData} />,
    consults: () => (
      <div className="flex flex-col gap-6">
        <VitalsTrend records={consultations} />
        <ConsultationTimeline records={consultations} patientId={patient.id} age={age} role={role}
          adding={addingConsultation} onAddingChange={setAddingConsultation} onRefresh={loadData} />
      </div>
    ),
    procedures: () => (
      <div className="flex flex-col gap-4">
        {canAct && <Button className="self-start" onClick={() => setDialog('procedure')}><Plus /> New procedure</Button>}
        {!procedures.length ? <EmptyState icon={ClipboardList} title="No procedures yet" /> : (
          <ul>
            {procedures.map(p => (
              <li key={p.id} className="border-b border-border-subtle py-3 last:border-b-0">
                <div className="flex items-center gap-3">
                  <h3 className="min-w-0 flex-1 truncate font-medium">{procedureName(p)}</h3>
                  <span className="text-12 text-text-muted">{formatDate(p.created_at)}</span>
                </div>
                {p.description && <p className="mt-0.5 text-13 text-text-3">{p.description}</p>}
                {p.consent_form_data?.notes && <p className="mt-0.5 text-13 text-text-muted">Note: {p.consent_form_data.notes}</p>}
                {p.signature_path && <p className="mt-1 flex items-center gap-1.5 text-12 text-success-text"><CheckCircle2 aria-hidden className="size-4" /> Consent signed</p>}
              </li>
            ))}
          </ul>
        )}
      </div>
    ),
    rx: () => <PrescriptionSection patient={shown} allergy={allergy ? allergy.notes : null} role={role} />,
    files: () => <RecordFiles patientId={patient.id} files={files} canEdit={isStaff} onChanged={loadData} />,
  };

  return (
    <section aria-label={`Record of ${shown.full_name}`} className="@container flex h-full min-h-0 flex-col bg-surface text-14 text-text">
      <header className="flex shrink-0 flex-col gap-4 p-5 pb-0">
        <div className="flex items-start gap-3">
          <Avatar name={shown.full_name} src={photoUrl(shown.profile_photo_path)} size="lg" />
          <div className="min-w-0 flex-1">
            <h2 className="break-words text-16 font-semibold">{shown.full_name}</h2>
            <p className="text-13 text-text-muted">{[age !== null && `${age} yrs`, shown.gender, shown.civil_status, shown.occupation].filter(Boolean).join(' · ')}</p>
            <div className="mt-1.5">
              {shown.verified_by_doctor
                ? <StatusPill tone="success">Verified{shown.verified_at && ` ${formatDate(shown.verified_at)}`}</StatusPill>
                : <StatusPill tone="warning">Not yet checked by doctor</StatusPill>}
            </div>
          </div>
          <div className="flex">
            {onToggleExpand && (
              <IconButton label={isExpanded ? 'Show the patient list' : 'Expand record'} size="sm" className="max-lg:hidden" onClick={onToggleExpand}>
                {isExpanded ? <Minimize2 /> : <Maximize2 />}
              </IconButton>
            )}
            <IconButton label="Close record" size="sm" onClick={() => askUnsaved(onClose)}><X /></IconButton>
          </div>
        </div>

        {canAct && (
          <div className="flex gap-2">
            {isStaff && (
              <Button variant="primary" className="max-w-[280px] flex-1" disabled={!record} onClick={() => { openTab('consults'); setAddingConsultation(true); }}>
                <Stethoscope /> Start consultation
              </Button>
            )}
            {role === 'admin' && record && !record.verified_by_doctor && (
              <Button variant="primary" className="max-w-[280px] flex-1" disabled={busy} onClick={toggleVerified}><ShieldCheck /> Verify patient</Button>
            )}
            <Button onClick={() => setDialog('book')}><CalendarPlus /> Book</Button>
            <KebabMenu variant="secondary" label="More patient actions" items={menu} />
          </div>
        )}

        {allergy && (
          <div role="note" className="flex items-start gap-2 rounded-panel border border-danger-border bg-danger-bg px-3 py-2.5 text-13 font-medium text-danger-text">
            <AlertTriangle aria-hidden className="mt-px size-4 shrink-0" />
            <span className="min-w-0 break-words">{allergy.notes ? `Allergy: ${allergy.notes}` : 'Has allergies. No details were written.'}</span>
          </div>
        )}
        <Tabs variant="underline" className="[&>[role=tablist]]:gap-3" label="Record sections" items={tabs} value={tab} onChange={openTab} />
      </header>

      <div className="min-h-0 flex-1 overflow-y-auto p-5">
        {!record ? (failed ? <LoadError what="this record" onRetry={loadData} /> : <RowsSkeleton rows={5} />)
          : opened.map(id => <div key={id} role="tabpanel" hidden={id !== tab} className={id === tab ? 'fade-in' : ''}>{content[id]()}</div>)}
      </div>

      {dialog === 'procedure' && <ProcedureModal patientId={patient.id} role={role} onClose={() => setDialog(null)} onSaved={loadData} />}
      {dialog === 'print' && <PrintOptionsModal patientName={shown.full_name} onClose={() => setDialog(null)} onPrint={print} />}
      {dialog === 'book' && <AppointmentModal patientId={patient.id} patientName={shown.full_name} onClose={() => setDialog(null)} onSaved={() => toast.success('Appointment saved.')} />}
      {dialog === 'unverify' && (
        <ConfirmDialog title="Remove verification?" confirmLabel="Remove verification" busy={busy} onCancel={() => setDialog(null)} onConfirm={toggleVerified}
          message={`${shown.full_name} will show as not yet checked until a doctor verifies the record again.`} />
      )}
      {dialog === 'archive' && (
        <ConfirmDialog danger title="Archive this patient?" confirmLabel="Archive patient" busy={busy} onCancel={() => setDialog(null)} onConfirm={archive}
          message={`${shown.full_name} will be hidden from the patient list. All records are kept. A Super Admin can restore them.`} />
      )}
    </section>
  );
}
