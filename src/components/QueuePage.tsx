import { useCallback, useEffect, useMemo, useState } from 'react';
import { Archive, ArrowDown, ArrowUp, ChevronDown, FileText, ListOrdered, RotateCcw, Search, UserCheck, UserPlus } from 'lucide-react';
import { toast } from '../hooks/useToast';
import { api } from '../lib/api';
import { compareNames, formatName, photoUrl, plural } from '../lib/format';
import { QUEUE_STATUS, waitTime } from '../lib/queue';
import type { Patient, QueueEntry } from '../types/index';
import AddPatientModal from './AddPatientModal';
import AppointmentModal from './AppointmentModal';
import DetailPanel from './DetailPanel';
import { Avatar, Button, Card, CardHeader, ConfirmDialog, Drawer, EmptyState, IconButton, Input, KebabMenu, LoadError, RowsSkeleton, StatusPill, Textarea, type MenuItem } from './ui';

function Remarks({ entry, onSave }: { entry: QueueEntry; onSave: (remarks: string) => Promise<void> }) {
  return (
    <Textarea label="Remarks" rows={2} autoFocus defaultValue={entry.remarks ?? ''} className="px-4 pb-4 sm:pl-[60px]"
      hint="Saves when you leave the field."
      onBlur={e => { if (e.target.value !== (entry.remarks ?? '')) onSave(e.target.value); }} />
  );
}

export default function QueuePage({ token, role, onQueueChanged, onPatientsChanged }: {
  token: string;
  role: string | null;
  /** Updates the count in the sidebar */
  onQueueChanged: () => void;
  onPatientsChanged: () => void;
}) {
  const [queue, setQueue] = useState<QueueEntry[] | null>(null);
  const [patients, setPatients] = useState<Patient[]>([]);
  const [failed, setFailed] = useState(false);
  const [search, setSearch] = useState('');
  const [expanded, setExpanded] = useState<string | null>(null);
  const [dragged, setDragged] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [adding, setAdding] = useState(false);
  const [record, setRecord] = useState<{ id: string; full_name: string } | null>(null);
  const [confirming, setConfirming] = useState<'reset' | 'archive' | QueueEntry | null>(null);
  const [followUp, setFollowUp] = useState<{ entry: QueueEntry; booking: boolean } | null>(null);
  const isStaff = role === 'staff';
  const isDoctor = role === 'admin';

  const load = useCallback(async () => {
    try {
      const [q, p] = await Promise.all([api('/api/queue', {}, token), isStaff ? api('/api/patients', {}, token) : []]);
      setQueue(q);
      setPatients(p);
      setFailed(false);
    } catch { setFailed(true); }
  }, [token, isStaff]);

  // Every 10 seconds, so the doctor and the staff see the same queue and the waiting times stay current
  useEffect(() => {
    load();
    const interval = setInterval(load, 10_000);
    return () => clearInterval(interval);
  }, [load]);

  const send = async (path: string, method: string, body: unknown, done?: string): Promise<boolean> => {
    setBusy(true);
    try {
      await api(path, { method, body: JSON.stringify(body) }, token);
      if (done) toast.success(done);
      await load();
      onQueueChanged();
      return true;
    } catch (err) { toast.error((err as Error).message); return false; }
    finally { setBusy(false); }
  };

  const entries = queue ?? [];
  const next = entries.find(q => q.status === 'waiting');
  const waiting = entries.filter(q => q.status === 'waiting').length;
  const done = entries.filter(q => q.status === 'done').length;

  const move = async (id: string, to: number) => {
    const from = entries.findIndex(q => q.id === id);
    if (from < 0 || from === to || to < 0 || to >= entries.length) return;
    const list = [...entries];
    list.splice(to, 0, ...list.splice(from, 1));
    const ordered = list.map((q, i) => ({ ...q, position: i + 1 }));
    setQueue(ordered); // shown at once; load() brings back the saved order if this fails
    try { await api('/api/queue/reorder', { method: 'PATCH', body: JSON.stringify(ordered.map(({ id, position }) => ({ id, position }))) }, token); }
    catch (err) { toast.error((err as Error).message); load(); }
  };

  const saveRemarks = async (entry: QueueEntry, remarks: string) => {
    try {
      await api(`/api/queue/${entry.id}/remarks`, { method: 'PATCH', body: JSON.stringify({ remarks }) }, token);
      setQueue(list => list && list.map(q => (q.id === entry.id ? { ...q, remarks } : q)));
    } catch (err) { toast.error(`Remarks were not saved: ${(err as Error).message}`); }
  };

  const confirm = async () => {
    if (confirming === 'reset') await send('/api/queue/reset', 'POST', {}, 'The queue was reset.');
    else if (confirming === 'archive') await send('/api/queue/archive', 'POST', {}, 'The day was archived.');
    else if (confirming && await send(`/api/queue/${confirming.id}/done`, 'PATCH', {}, 'Consultation marked as done.')) setFollowUp({ entry: confirming, booking: false });
    setConfirming(null);
  };

  const found = useMemo(() => patients
    .filter(p => p.full_name.toLowerCase().includes(search.trim().toLowerCase()))
    .sort((a, b) => compareNames(a.full_name, b.full_name)), [patients, search]);

  const pageMenu: MenuItem[] = [
    ...(isStaff ? [{ label: 'Archive day', icon: Archive, onSelect: () => setConfirming('archive') }] : []),
    ...(isDoctor ? [{ label: 'Reset queue', icon: RotateCcw, danger: true, onSelect: () => setConfirming('reset') }] : []),
  ];

  return (
    <div className="flex-1 overflow-y-auto p-4 md:p-6">
      <div className="mb-4 flex flex-wrap items-center gap-2">
        <div className="mr-auto">
          <h1 className="text-24 font-semibold">Queue</h1>
          <p className="text-13 text-text-muted">{queue ? `${waiting} waiting · ${done} done today` : 'Loading today\'s queue'}</p>
        </div>
        {isDoctor && (
          <Button variant="primary" disabled={!next || busy} onClick={() => next && send(`/api/queue/${next.id}/status`, 'PATCH', { status: 'in_consultation' })}>
            <UserCheck /> Call next patient
          </Button>
        )}
        {isStaff && <Button variant="primary" onClick={() => setAdding(true)}><UserPlus /> New patient</Button>}
        {pageMenu.length > 0 && <KebabMenu label="Queue actions" variant="secondary" items={pageMenu.map(i => ({ ...i, disabled: !entries.length }))} />}
      </div>

      <div className={`grid grid-cols-1 items-start gap-4 ${isStaff ? 'lg:grid-cols-[minmax(0,1fr)_340px]' : ''}`}>
        <Card>
          {!queue ? (failed ? <LoadError what="the queue" onRetry={load} /> : <RowsSkeleton />)
            : !entries.length ? <EmptyState icon={ListOrdered} title="The queue is empty" message={isStaff ? 'Add patients from the list on this page.' : 'Patients appear here after staff add them.'} />
            : (
              <ol>
                {entries.map((q, i) => {
                  const status = QUEUE_STATUS[q.status];
                  const open = expanded === q.id;
                  return (
                    <li key={q.id} draggable={isStaff && !open}
                      onDragStart={() => setDragged(q.id)} onDragEnd={() => setDragged(null)} onDragOver={e => e.preventDefault()}
                      onDrop={() => { if (dragged) move(dragged, i); setDragged(null); }}
                      onDoubleClick={e => { if (!(e.target as HTMLElement).closest('button, textarea')) setRecord({ id: q.patient_id, full_name: q.patient_name }); }}
                      className={`border-b border-border-subtle transition-opacity last:border-b-0 ${isStaff ? 'cursor-grab' : ''} ${dragged === q.id ? 'opacity-50' : ''}`}>
                      <div className="flex items-center gap-3 px-4 py-3">
                        <span className="w-5 shrink-0 text-right text-13 font-medium text-text-muted">{q.position}</span>
                        <Avatar name={q.patient_name} src={photoUrl(q.profile_photo_path)} />
                        <div className="min-w-0 flex-1">
                          <p title={q.patient_name} className={`truncate font-medium ${q.status === 'done' ? 'text-text-muted' : ''}`}>{formatName(q.patient_name)}</p>
                          <p className="truncate text-12 text-text-muted">
                            {[q.status === 'waiting' && `Waiting ${waitTime(q)}`, q.status === 'in_consultation' && `Added ${waitTime(q)} ago`, !open && q.remarks].filter(Boolean).join(' · ')}
                          </p>
                        </div>
                        <StatusPill tone={status.tone}>{status.label}</StatusPill>
                        {isDoctor && q.status === 'in_consultation' && <Button size="sm" disabled={busy} onClick={() => setConfirming(q)}>Done</Button>}
                        <span className="flex">
                          <IconButton size="sm" label={`${open ? 'Hide' : 'Show'} remarks for ${q.patient_name}`} aria-expanded={open} onClick={() => setExpanded(open ? null : q.id)}>
                            <ChevronDown className={`transition-transform duration-150 ${open ? 'rotate-180' : ''}`} />
                          </IconButton>
                          <KebabMenu size="sm" label={`Actions for ${q.patient_name}`} items={[
                            { label: 'View record', icon: FileText, onSelect: () => setRecord({ id: q.patient_id, full_name: q.patient_name }) },
                            ...(isStaff ? [
                              { label: 'Move up', icon: ArrowUp, disabled: i === 0, onSelect: () => { move(q.id, i - 1); } },
                              { label: 'Move down', icon: ArrowDown, disabled: i === entries.length - 1, onSelect: () => { move(q.id, i + 1); } },
                            ] : []),
                          ]} />
                        </span>
                      </div>
                      {open && <Remarks entry={q} onSave={remarks => saveRemarks(q, remarks)} />}
                    </li>
                  );
                })}
              </ol>
            )}
        </Card>

        {isStaff && (
          <Card>
            <CardHeader title="Add to queue" className="pb-3!" />
            <div className="relative px-4 pb-3">
              <Search aria-hidden className="absolute left-7 top-[18px] z-10 size-4 -translate-y-1/2 text-text-muted" />
              <Input aria-label="Search patients" placeholder="Search patients" value={search} onChange={e => setSearch(e.target.value)} inputClassName="pl-9" />
            </div>
            <ul className="max-h-[480px] overflow-y-auto border-t border-border">
              {found.slice(0, 50).map(p => {
                const inQueue = entries.some(q => q.patient_id === p.id);
                return (
                  <li key={p.id} className="flex items-center gap-3 border-b border-border-subtle px-4 py-2 last:border-b-0">
                    <Avatar name={p.full_name} src={photoUrl(p.profile_photo_path)} size="sm" />
                    <span title={p.full_name} className="min-w-0 flex-1 truncate text-13 font-medium">{formatName(p.full_name)}</span>
                    <Button size="sm" disabled={inQueue || busy} aria-label={inQueue ? `${p.full_name} is in the queue` : `Add ${p.full_name} to the queue`}
                      onClick={() => send('/api/queue', 'POST', { patient_id: p.id })}>{inQueue ? 'Added' : 'Add'}</Button>
                  </li>
                );
              })}
              {!found.length && <li className="px-4 py-6 text-center text-13 text-text-muted">{queue ? 'No patients found.' : 'Loading patients'}</li>}
              {found.length > 50 && <li className="px-4 py-3 text-12 text-text-muted">Showing 50 of {plural(found.length, 'patient')}. Type a name to narrow the list.</li>}
            </ul>
          </Card>
        )}
      </div>

      {confirming && (
        <ConfirmDialog busy={busy} danger={confirming === 'reset'} onCancel={() => setConfirming(null)} onConfirm={confirm}
          {...(confirming === 'reset'
            ? { title: 'Reset today\'s queue?', confirmLabel: 'Reset queue', message: 'Every entry of today will be deleted, including patients already seen. They will no longer count in the dashboard. This cannot be undone.' }
            : confirming === 'archive'
              ? { title: 'Archive the day?', confirmLabel: 'Archive day', message: 'Today\'s queue will be cleared from this page. The visits are kept for the dashboard.' }
              : { title: 'Mark as done?', confirmLabel: 'Mark as done', message: `The consultation of ${confirming.patient_name} will be marked as complete.` })} />
      )}

      {record && (
        <Drawer wide label={`Record of ${record.full_name}`} onClose={() => setRecord(null)}>
          <DetailPanel key={record.id} patient={record} token={token} role={role} onClose={() => setRecord(null)} onRefresh={() => { load(); onPatientsChanged(); }} />
        </Drawer>
      )}

      {adding && (
        <AddPatientModal token={token} onClose={() => setAdding(false)}
          onSaved={async patient => { onPatientsChanged(); await send('/api/queue', 'POST', { patient_id: patient.id }); }} />
      )}

      {followUp && (followUp.booking
        ? <AppointmentModal token={token} patientId={followUp.entry.patient_id} patientName={followUp.entry.patient_name} onClose={() => setFollowUp(null)} onSaved={() => toast.success('Appointment saved.')} />
        : <ConfirmDialog title="Book a follow-up?" message={`The consultation of ${followUp.entry.patient_name} is complete.`} confirmLabel="Book follow-up" cancelLabel="Not now"
            onCancel={() => setFollowUp(null)} onConfirm={() => setFollowUp({ ...followUp, booking: true })} />)}
    </div>
  );
}
