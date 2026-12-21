import { useCallback, useEffect, useState } from 'react';
import { Archive, RotateCcw, Trash2 } from 'lucide-react';
import { toast } from '../hooks/useToast';
import { api } from '../lib/api';
import { ageOf, compareNames, formatDate, formatName, formatPhone, photoUrl } from '../lib/format';
import type { Patient } from '../types/index';
import { Avatar, Button, Card, ConfirmDialog, EmptyState, KebabMenu, LoadError, RowsSkeleton, Table, Td, Th, Tr } from './ui';

type ArchivedPatient = Patient & { archived_at: string; archived_by_name: string | null };

/** Super Admin only: restore an archived patient, or delete the record for good */
export default function ArchivedPatients({ token, onChanged }: { token: string; onChanged?: () => void }) {
  const [patients, setPatients] = useState<ArchivedPatient[] | null>(null);
  const [failed, setFailed] = useState(false);
  const [deleting, setDeleting] = useState<ArchivedPatient | null>(null);
  const [busy, setBusy] = useState(false);

  const load = useCallback(async () => {
    setFailed(false);
    try {
      const list: ArchivedPatient[] = await api('/api/patients/archived/list', {}, token);
      setPatients(list.sort((a, b) => compareNames(a.full_name, b.full_name)));
    } catch { setFailed(true); }
  }, [token]);

  useEffect(() => { load(); }, [load]);

  const run = async (request: () => Promise<unknown>, done: string) => {
    setBusy(true);
    try {
      await request();
      toast.success(done);
      onChanged?.();
      await load();
    } catch (err) { toast.error((err as Error).message); }
    finally { setBusy(false); setDeleting(null); }
  };

  if (failed) return <Card><LoadError what="archived patients" onRetry={load} /></Card>;
  if (!patients) return <Card><RowsSkeleton /></Card>;
  if (!patients.length) return <Card><EmptyState icon={Archive} title="No archived patients" message="Patients that staff archive appear here." /></Card>;

  return (
    <Card>
      <Table className="min-w-[640px]">
        <thead><tr><Th>Patient</Th><Th>Age · Sex</Th><Th>Phone</Th><Th>Archived</Th><Th><span className="sr-only">Actions</span></Th></tr></thead>
        <tbody>
          {patients.map(p => (
            <Tr key={p.id}>
              <Td>
                <span className="flex items-center gap-3 font-medium">
                  <Avatar name={p.full_name} src={photoUrl(p.profile_photo_path)} />
                  <span title={p.full_name}>{formatName(p.full_name)}</span>
                </span>
              </Td>
              <Td className="text-text-2">{[ageOf(p), p.gender].filter(v => v !== null && v !== '').join(' · ') || '—'}</Td>
              <Td className="whitespace-nowrap text-text-2">{formatPhone(p.contact_number)}</Td>
              <Td className="text-text-2">{formatDate(p.archived_at)}{p.archived_by_name && <span className="block text-12 text-text-muted">by {p.archived_by_name}</span>}</Td>
              <Td>
                <span className="flex items-center justify-end gap-1">
                  <Button size="sm" disabled={busy}
                    onClick={() => run(() => api(`/api/patients/${p.id}/restore`, { method: 'POST' }, token), `${p.full_name} is back in the patient list.`)}>
                    <RotateCcw /> Restore
                  </Button>
                  <KebabMenu label={`More actions for ${p.full_name}`} size="sm"
                    items={[{ label: 'Delete permanently', icon: Trash2, danger: true, onSelect: () => setDeleting(p) }]} />
                </span>
              </Td>
            </Tr>
          ))}
        </tbody>
      </Table>
      {deleting && (
        <ConfirmDialog danger busy={busy} title="Delete this patient permanently?" confirmLabel="Delete permanently"
          message={`All records of ${deleting.full_name} will be erased: consultations, prescriptions and files. This cannot be undone.`}
          onCancel={() => setDeleting(null)}
          onConfirm={() => run(() => api(`/api/patients/${deleting.id}/permanent`, { method: 'DELETE' }, token), `${deleting.full_name} was permanently deleted.`)} />
      )}
    </Card>
  );
}
