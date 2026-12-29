import { useCallback, useEffect, useMemo, useState } from 'react';
import { ClipboardList, Printer, RefreshCw } from 'lucide-react';
import { toast } from '../hooks/useToast';
import { api } from '../lib/api';
import { escapeHtml, formatDate, formatDateTime, localDay, plural } from '../lib/format';
import { printPage } from '../lib/printRecord';
import { monthKey } from '../lib/schedule';
import type { AuditLog } from '../types/index';
import { Avatar, Button, Card, EmptyState, IconButton, Input, LoadError, Modal, RowsSkeleton, Select, StatusPill, Table, Td, Th, Tr, type StatusTone } from './ui';

const ACTIONS: Record<string, { label: string; tone: StatusTone }> = {
  LOGIN: { label: 'Signed in', tone: 'neutral' },
  LOGOUT: { label: 'Signed out', tone: 'neutral' },
  CREATE: { label: 'Added', tone: 'success' },
  UPDATE: { label: 'Updated', tone: 'info' },
  ARCHIVE: { label: 'Archived', tone: 'warning' },
  RESTORE: { label: 'Restored', tone: 'success' },
  PERMANENT_DELETE: { label: 'Deleted permanently', tone: 'danger' },
  DELETE: { label: 'Deleted', tone: 'danger' },
  MARK_REVIEWED: { label: 'Reviewed', tone: 'success' },
  QUEUE_ADD: { label: 'Added to queue', tone: 'info' },
  QUEUE_REMOVE: { label: 'Removed from queue', tone: 'warning' },
  QUEUE_RESET: { label: 'Queue reset', tone: 'warning' },
  QUEUE_ARCHIVE: { label: 'Day closed', tone: 'neutral' },
  APPOINTMENT_CONFIRMED: { label: 'Appointment confirmed', tone: 'success' },
  APPOINTMENT_ATTENDED: { label: 'Appointment attended', tone: 'info' },
  APPOINTMENT_CANCELLED: { label: 'Appointment cancelled', tone: 'danger' },
  APPOINTMENT_RESCHEDULED: { label: 'Appointment moved', tone: 'info' },
  APPOINTMENT_NO_SHOW: { label: 'No-show', tone: 'danger' },
  PROCEDURE_ADDED: { label: 'Procedure added', tone: 'info' },
  CONSENT_SIGNED: { label: 'Consent signed', tone: 'success' },
  ACCOUNT_LOCKED: { label: 'Account locked', tone: 'danger' },
  UNLOCK_ACCOUNT: { label: 'Account unlocked', tone: 'success' },
  APPROVE_ACCOUNT: { label: 'Account approved', tone: 'success' },
  RESET_MFA: { label: 'Authenticator reset', tone: 'warning' },
  ENABLE_MFA: { label: 'Authenticator turned on', tone: 'success' },
  DISABLE_MFA: { label: 'Authenticator turned off', tone: 'warning' },
  CHANGE_PASSWORD: { label: 'Password changed', tone: 'warning' },
  DISABLE_ACCOUNT: { label: 'Account disabled', tone: 'warning' },
  ENABLE_ACCOUNT: { label: 'Account enabled', tone: 'success' },
  ADD_GOOGLE_EMAIL: { label: 'Google address added', tone: 'success' },
  REMOVE_GOOGLE_EMAIL: { label: 'Google address removed', tone: 'warning' },
  SKIP_MFA: { label: 'Signed in without authenticator', tone: 'warning' },
};
const actionOf = (action: string) => ACTIONS[action] ?? { label: action.replace(/_/g, ' ').toLowerCase(), tone: 'neutral' as const };

// The log stores the email of the account, not its display name
const actorOf = (log: AuditLog): string => (log.user_email ? log.user_email.split('@')[0].replace(/[._]+/g, ' ').replace(/\b\w/g, c => c.toUpperCase()) : 'System');

const PAGE = 50;
const LIMIT = 500; // the server sends at most this many

function reportHtml(logs: AuditLog[], day: string): string {
  const count = (test: (l: AuditLog) => boolean) => logs.filter(test).length;
  const rows = logs.map(l => [new Date(l.created_at).toLocaleTimeString('en-US', { hour: 'numeric', minute: '2-digit' }), actorOf(l), actionOf(l.action).label, l.description]);
  return `<!DOCTYPE html><html lang="en"><head><meta charset="utf-8"><title>Daily audit report, ${formatDate(day)}</title><style>
  body { font: 12px/1.5 "Inter Variable", system-ui, sans-serif; color: #0F172A; margin: 24px; }
  h1 { font-size: 20px; margin: 0; } p { color: #475569; }
  table { width: 100%; border-collapse: collapse; } th, td { border: 1px solid #E2E8F0; padding: 6px 8px; text-align: left; vertical-align: top; }
  th { font-weight: 600; background: #F8FAFC; } tr { break-inside: avoid; }
</style></head><body>
<h1>Daily audit report</h1>
<p>ABCare Clinic · ${formatDate(day)} · Printed ${formatDateTime(new Date())}</p>
<p>${plural(logs.length, 'event')} · Sign ins: ${count(l => l.action === 'LOGIN')} · Patients added: ${count(l => l.action === 'CREATE' && l.entity_type === 'patient')} · Consultations reviewed: ${count(l => l.action === 'MARK_REVIEWED')} · Queue events: ${count(l => l.action.startsWith('QUEUE'))}</p>
<table><thead><tr><th>Time</th><th>Actor</th><th>Action</th><th>Target</th></tr></thead><tbody>${
  rows.map(r => `<tr>${r.map(c => `<td>${escapeHtml(c)}</td>`).join('')}</tr>`).join('')}</tbody></table>
</body></html>`;
}

function PrintReport({ onClose }: { onClose: () => void }) {
  const [day, setDay] = useState(localDay());
  const [message, setMessage] = useState('');
  const print = () => {
    setMessage('');
    const page = api(`/api/audit-logs?date=${day}`).then((logs: AuditLog[]) => {
      if (!logs.length) throw new Error(`Nothing was recorded on ${formatDate(day)}.`);
      return reportHtml(logs, day);
    });
    page.then(onClose, (err: Error) => setMessage(err.message));
    try { printPage(page); } catch (err) { toast.error((err as Error).message); }
  };
  return (
    <Modal size="sm" title="Print daily report" onClose={onClose}
      footer={<><Button onClick={onClose}>Cancel</Button><Button variant="primary" disabled={!day} onClick={print}><Printer /> Print</Button></>}>
      <Input type="date" label="Day" max={localDay()} value={day} error={message} onChange={e => { setDay(e.target.value); setMessage(''); }} />
    </Modal>
  );
}

export default function AuditPage() {
  const [logs, setLogs] = useState<AuditLog[] | null>(null);
  const [failed, setFailed] = useState(false);
  const [month, setMonth] = useState('');
  const [actor, setActor] = useState('');
  const [action, setAction] = useState('');
  const [search, setSearch] = useState('');
  const [shown, setShown] = useState(PAGE);
  const [printing, setPrinting] = useState(false);

  const load = useCallback(async () => {
    setFailed(false);
    try { setLogs(await api(`/api/audit-logs${month ? `?month=${month}` : ''}`)); }
    catch { setFailed(true); }
  }, [month]);
  useEffect(() => { setLogs(null); load(); }, [load]);
  useEffect(() => { setShown(PAGE); }, [month, actor, action, search]);

  const months = useMemo(() => Array.from({ length: 12 }, (_, i) => new Date(new Date().getFullYear(), new Date().getMonth() - i, 1)), []);
  // The current choice stays in the list even when the loaded month has none of it
  const actors = [...new Set([...(logs ?? []).map(l => l.user_email ?? ''), ...(actor ? [actor] : [])])].filter(Boolean).sort();
  const actions = [...new Set([...(logs ?? []).map(l => l.action), ...(action ? [action] : [])])].sort((a, b) => actionOf(a).label.localeCompare(actionOf(b).label));

  const query = search.trim().toLowerCase();
  const found = (logs ?? []).filter(l => (!actor || l.user_email === actor) && (!action || l.action === action)
    && (!query || `${l.description} ${l.user_email} ${actionOf(l.action).label}`.toLowerCase().includes(query)));
  const filtered = !!(actor || action || query);

  return (
    <div className="flex-1 overflow-y-auto p-4 md:p-6">
      <div className="mb-4 flex flex-wrap items-center gap-2">
        <div className="mr-auto">
          <h1 className="text-24 font-semibold">Audit log</h1>
          <p className="text-13 text-text-muted">{logs ? `${plural(found.length, 'event')}${logs.length === LIMIT ? `. Only the latest ${LIMIT} are loaded; choose a month for older ones.` : ''}` : 'Loading events'}</p>
        </div>
        <Button onClick={() => setPrinting(true)}><Printer /> Print daily report</Button>
        <IconButton label="Refresh" variant="secondary" onClick={load}><RefreshCw /></IconButton>
      </div>

      <div className="mb-4 grid grid-cols-1 gap-2 sm:grid-cols-2 lg:grid-cols-[minmax(0,1fr)_180px_200px_180px]">
        <Input aria-label="Search events" placeholder="Search events" value={search} onChange={e => setSearch(e.target.value)} />
        <Select aria-label="Actor" value={actor} onChange={e => setActor(e.target.value)}>
          <option value="">All actors</option>
          {actors.map(a => <option key={a} value={a}>{a}</option>)}
        </Select>
        <Select aria-label="Action" value={action} onChange={e => setAction(e.target.value)}>
          <option value="">All actions</option>
          {actions.map(a => <option key={a} value={a}>{actionOf(a).label}</option>)}
        </Select>
        <Select aria-label="Month" value={month} onChange={e => setMonth(e.target.value)}>
          <option value="">All months</option>
          {months.map(m => <option key={monthKey(m)} value={monthKey(m)}>{m.toLocaleDateString('en-US', { month: 'long', year: 'numeric' })}</option>)}
        </Select>
      </div>

      <Card>
        {failed ? <LoadError what="the audit log" onRetry={load} /> : !logs ? <RowsSkeleton rows={8} />
          : !found.length ? (
            <EmptyState icon={ClipboardList} title={filtered || month ? 'No events match' : 'No events yet'}
              message={filtered || month ? undefined : 'Sign ins, patient records, queue and appointment changes appear here.'}
              action={filtered || month ? <Button onClick={() => { setActor(''); setAction(''); setSearch(''); setMonth(''); }}>Clear filters</Button> : undefined} />
          ) : <>
            <Table className="min-w-[760px]">
              <thead><tr><Th>Time</Th><Th>Actor</Th><Th>Action</Th><Th>Target</Th></tr></thead>
              <tbody>
                {found.slice(0, shown).map(l => (
                  <Tr key={l.id}>
                    <Td className="whitespace-nowrap text-13 text-text-3">{formatDateTime(l.created_at)}</Td>
                    <Td><span title={l.user_email} className="flex items-center gap-2.5 whitespace-nowrap font-medium"><Avatar size="sm" name={actorOf(l)} />{actorOf(l)}</span></Td>
                    <Td><StatusPill tone={actionOf(l.action).tone}>{actionOf(l.action).label}</StatusPill></Td>
                    <Td className="break-words text-text-2">{l.description}</Td>
                  </Tr>
                ))}
              </tbody>
            </Table>
            {found.length > shown && <div className="border-t border-border p-3 text-center"><Button onClick={() => setShown(n => n + PAGE)}>Show {Math.min(PAGE, found.length - shown)} more</Button></div>}
          </>}
      </Card>
      {printing && <PrintReport onClose={() => setPrinting(false)} />}
    </div>
  );
}
