import { useEffect, useMemo, useState } from 'react';
import { UserPlus, Users } from 'lucide-react';
import { ageOf, cabinetOf, compareNames, formatDate, formatName, formatPhone, photoUrl, plural } from '../lib/format';
import type { Patient, QueueEntry } from '../types/index';
import ArchivedPatients from './ArchivedPatients';
import { Avatar, Button, Card, EmptyState, FIELD, LoadError, RowsSkeleton, StatusPill, Table, Tabs, Td, Th, Tr, type TabItem } from './ui';

const PAGE_SIZE = 10;

type Tab = 'all' | 'queue' | 'unverified' | 'archived';

const time = (value: string | null | undefined) => (value ? new Date(value).getTime() : 0);

const SORTS = {
  name: { label: 'Last name A–Z', compare: (a: Patient, b: Patient) => compareNames(a.full_name, b.full_name) },
  nameDesc: { label: 'Last name Z–A', compare: (a: Patient, b: Patient) => compareNames(b.full_name, a.full_name) },
  visit: { label: 'Last visit', compare: (a: Patient, b: Patient) => time(b.last_visit_date) - time(a.last_visit_date) || compareNames(a.full_name, b.full_name) },
  added: { label: 'Newest record', compare: (a: Patient, b: Patient) => time(b.created_at) - time(a.created_at) },
};
type Sort = keyof typeof SORTS;

const ageAndSex = (p: Patient) =>
  [ageOf(p), p.gender && (/^(fe)?male$/i.test(p.gender) ? p.gender[0].toUpperCase() : p.gender)].filter(v => v !== null && v !== '').join(' · ') || '—';

function PatientStatus({ patient, entry }: { patient: Patient; entry?: QueueEntry }) {
  if (entry?.status === 'in_consultation') return <StatusPill tone="info">In consult</StatusPill>;
  if (entry) return <StatusPill tone="info">In queue · #{entry.position}</StatusPill>;
  return patient.verified_by_doctor ? <StatusPill tone="success">Verified</StatusPill> : <StatusPill tone="warning">Unverified</StatusPill>;
}

interface Props {
  token: string;
  role: string | null;
  patients: Patient[];
  queue: QueueEntry[] | null;
  loading: boolean;
  failed: boolean;
  selectedId: string | null;
  onSelect: (patient: Patient) => void;
  onAdd: () => void;
  onRefresh: () => void;
}

export default function PatientsPage({ token, role, patients, queue, loading, failed, selectedId, onSelect, onAdd, onRefresh }: Props) {
  const [tab, setTab] = useState<Tab>('all');
  const [cabinet, setCabinet] = useState('');
  const [sort, setSort] = useState<Sort>('name');
  const [page, setPage] = useState(0);

  const queued = useMemo(() => new Map((queue ?? []).filter(q => q.status !== 'done').map(q => [q.patient_id, q])), [queue]);
  const inQueue = patients.filter(p => queued.has(p.id)).length;
  const cabinets = useMemo(() => [...new Set(patients.map(p => cabinetOf(p.full_name)))].sort(), [patients]);

  const rows = useMemo(() => patients
    .filter(p => (tab === 'queue' ? queued.has(p.id) : tab === 'unverified' ? !p.verified_by_doctor : true)
      && (!cabinet || cabinetOf(p.full_name) === cabinet))
    .sort(SORTS[sort].compare), [patients, queued, tab, cabinet, sort]);

  const lastPage = Math.max(0, Math.ceil(rows.length / PAGE_SIZE) - 1);
  const current = Math.min(page, lastPage);
  const shown = rows.slice(current * PAGE_SIZE, (current + 1) * PAGE_SIZE);

  // A patient opened from the search shows its own page of the table
  useEffect(() => {
    const index = rows.findIndex(p => p.id === selectedId);
    if (index >= 0) setPage(Math.floor(index / PAGE_SIZE));
  }, [selectedId]);

  const tabs: TabItem<Tab>[] = [
    { id: 'all', label: 'All', count: patients.length },
    { id: 'queue', label: 'In queue', count: inQueue },
    { id: 'unverified', label: 'Unverified', count: patients.filter(p => !p.verified_by_doctor).length },
    ...(role === 'superadmin' ? [{ id: 'archived' as const, label: 'Archived' }] : []),
  ];
  const select = `${FIELD} h-9 w-auto! cursor-pointer border-border text-13`;
  const compact = selectedId !== null; // the record panel takes the space of the last columns

  return (
    <div className="flex min-w-0 flex-1 flex-col gap-4 overflow-y-auto p-4 md:p-6">
      <div className="flex flex-wrap items-center gap-3">
        <div className="mr-auto">
          <h1 className="text-24 font-semibold">Patients</h1>
          <p className="text-13 text-text-muted">
            {loading && !patients.length ? 'Loading records' : `${plural(patients.length, 'active record')}${queue ? ` · ${inQueue} in today's queue` : ''}`}
          </p>
        </div>
        {role === 'superadmin' && <StatusPill>Read-only view</StatusPill>}
        {role === 'staff' && <Button variant="primary" onClick={onAdd}><UserPlus /> New patient</Button>}
      </div>

      <div className="flex flex-wrap items-center gap-2">
        <Tabs label="Patient list" items={tabs} value={tab} onChange={t => { setTab(t); setPage(0); }} className="mr-auto" />
        {tab !== 'archived' && <>
          <select aria-label="Cabinet" value={cabinet} onChange={e => { setCabinet(e.target.value); setPage(0); }} className={select}>
            <option value="">All cabinets</option>
            {cabinets.map(c => <option key={c} value={c}>Cabinet {c}</option>)}
          </select>
          <select aria-label="Sort by" value={sort} onChange={e => { setSort(e.target.value as Sort); setPage(0); }} className={select}>
            {Object.entries(SORTS).map(([id, s]) => <option key={id} value={id}>Sort: {s.label}</option>)}
          </select>
        </>}
      </div>

      {tab === 'archived' ? <ArchivedPatients token={token} onChanged={onRefresh} /> : (
        <Card className="shrink-0">
          {failed && !patients.length ? <LoadError what="patients" onRetry={onRefresh} />
            : loading && !patients.length ? <RowsSkeleton rows={8} />
            : !rows.length ? (
              <EmptyState icon={Users}
                title={!patients.length ? 'No patients yet' : tab === 'queue' ? 'No patients in the queue' : tab === 'unverified' && !cabinet ? 'Every patient is verified' : 'No patients match these filters'}
                message={!patients.length ? 'Records appear here after staff add a patient.' : undefined}
                action={cabinet ? <Button onClick={() => setCabinet('')}>Show all cabinets</Button> : undefined} />
            ) : (
              <>
                <Table className={compact ? 'min-w-[420px]' : 'min-w-[640px]'}>
                  <thead>
                    <tr>
                      <Th>Patient</Th><Th>Age · Sex</Th>
                      {!compact && <><Th>Phone</Th><Th>Last visit</Th></>}
                      <Th>Status</Th>
                    </tr>
                  </thead>
                  <tbody>
                    {shown.map(p => (
                      <Tr key={p.id} selected={p.id === selectedId} onClick={() => onSelect(p)}>
                        <Td>
                          <span className="flex items-center gap-3">
                            <Avatar name={p.full_name} src={photoUrl(p.profile_photo_path)} selected={p.id === selectedId} />
                            <span>
                              <span title={p.full_name} className="block font-medium">{formatName(p.full_name)}</span>
                              <span className="block text-12 text-text-muted">Cabinet {cabinetOf(p.full_name)}</span>
                            </span>
                          </span>
                        </Td>
                        <Td className="whitespace-nowrap text-text-2">{ageAndSex(p)}</Td>
                        {!compact && <>
                          <Td className="whitespace-nowrap text-text-2">{formatPhone(p.contact_number)}</Td>
                          <Td className="whitespace-nowrap">
                            {p.last_visit_date ? <span className="text-text-2">{formatDate(p.last_visit_date)}</span> : <span className="text-text-muted">No visits yet</span>}
                          </Td>
                        </>}
                        <Td><PatientStatus patient={p} entry={queued.get(p.id)} /></Td>
                      </Tr>
                    ))}
                  </tbody>
                </Table>
                <div className="flex items-center gap-2 border-t border-border px-4 py-3 text-13 text-text-muted">
                  <span role="status" className="mr-auto">
                    Showing {current * PAGE_SIZE + 1}–{current * PAGE_SIZE + shown.length} of {rows.length}
                  </span>
                  <Button size="sm" disabled={current === 0} onClick={() => setPage(current - 1)}>Previous</Button>
                  <Button size="sm" disabled={current === lastPage} onClick={() => setPage(current + 1)}>Next</Button>
                </div>
              </>
            )}
        </Card>
      )}
    </div>
  );
}
