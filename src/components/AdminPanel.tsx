import { useCallback, useEffect, useState, type FormEvent, type ReactNode } from 'react';
import { Ban, BookOpen, Check, ClipboardList, KeyRound, LockOpen, Mail, Pencil, Plus, ShieldOff, Trash2, UserCheck, UserX, X } from 'lucide-react';
import { toast } from '../hooks/useToast';
import { useChanged, useUnsaved } from '../hooks/useUnsaved';
import { api } from '../lib/api';
import { askUnsaved } from '../lib/unsaved';
import { formatDate, formatDateTime, formatName, plural } from '../lib/format';
import { passwordError } from '../lib/signInRules';
import ArchivedPatients from './ArchivedPatients';
import { PasswordChecklist, PasswordInput } from './AuthFields';
import { Avatar, Button, Card, ConfirmDialog, EmptyState, IconButton, Input, KebabMenu, LoadError, Modal, RowsSkeleton, Select, StatusPill, Table, Tabs, Td, Textarea, Th, Tr, type StatusTone } from './ui';
import { useDialog } from './ui/useDialog';

interface UserAccount {
  id: string;
  email: string;
  name: string;
  display_name: string | null;
  role: string;
  mfa_enabled: boolean;
  approved: boolean;
  disabled: boolean;
  last_login: string | null;
  /** Set only while the account is locked after 5 wrong passwords */
  locked_until: string | null;
}
interface GoogleEmail { email: string; role: string; }
interface StatusLogEntry {
  id: number;
  patient_name: string;
  old_status: string;
  new_status: string;
  changed_by: string;
  changed_at: string;
  change_reason: string | null;
}
interface FaqEntry { id: string; category: string; question: string; answer: string; sort_order: number; }

const ROLES: Record<string, { label: string; tone: StatusTone }> = {
  superadmin: { label: 'Super Admin', tone: 'warning' },
  admin: { label: 'Doctor', tone: 'info' },
  staff: { label: 'Staff', tone: 'neutral' },
};
const STATUSES: Record<string, { label: string; tone: StatusTone }> = {
  confirmed: { label: 'Confirmed', tone: 'success' },
  pending: { label: 'Pending', tone: 'warning' },
  attended: { label: 'Attended', tone: 'info' },
  no_show: { label: 'No-show', tone: 'danger' },
  cancelled: { label: 'Cancelled', tone: 'neutral' },
};
const nameOf = (u: UserAccount) => u.display_name || u.name || u.email;

/** One list from the server, with reload */
function useList<T>(path: string) {
  const [items, setItems] = useState<T[] | null>(null);
  const [failed, setFailed] = useState(false);
  const load = useCallback(async () => {
    setFailed(false);
    try { setItems(await api(path)); }
    catch { setFailed(true); }
  }, [path]);
  useEffect(() => { load(); }, [load]);
  return { items, setItems, failed, load };
}

/** Sends a change and says how it ended */
function useAction() {
  const [busy, setBusy] = useState(false);
  const run = async (request: () => Promise<unknown>, done: string): Promise<boolean> => {
    setBusy(true);
    try { await request(); toast.success(done); return true; }
    catch (err) { toast.error((err as Error).message); return false; }
    finally { setBusy(false); }
  };
  return { busy, run };
}

function Heading({ title, note, action }: { title: string; note?: ReactNode; action?: ReactNode }) {
  return (
    <div className="mb-3 flex flex-wrap items-center gap-3">
      <div className="mr-auto"><h2 className="text-16 font-semibold">{title}</h2>{note && <p className="text-13 text-text-muted">{note}</p>}</div>
      {action}
    </div>
  );
}

function Users() {
  const { items: users, failed, load } = useList<UserAccount>('/api/auth/users');
  const { busy, run } = useAction();
  const [dialog, setDialog] = useState<{ kind: 'password' | 'authenticator' | 'disable' | 'delete'; user: UserAccount } | null>(null);
  const [next, setNext] = useState('');
  const close = () => { setDialog(null); setNext(''); };

  const change = async (path: string, init: RequestInit, done: string) => {
    if (await run(() => api(`/api/auth/users/${path}`, init), done)) { close(); load(); }
  };

  return (
    <>
      <Heading title="Accounts" note={users && plural(users.length, 'account')} />
      <Card>
        {failed ? <LoadError what="accounts" onRetry={load} /> : !users ? <RowsSkeleton /> : (
          <Table className="min-w-[760px]">
            <thead><tr><Th>Account</Th><Th>Role</Th><Th>Status</Th><Th>Authenticator</Th><Th>Last sign in</Th><Th><span className="sr-only">Actions</span></Th></tr></thead>
            <tbody>
              {users.map(u => (
                <Tr key={u.id}>
                  <Td>
                    <span className="flex items-center gap-3"><Avatar name={nameOf(u)} />
                      <span className="min-w-0"><span className="block font-medium">{nameOf(u)}</span><span className="block text-12 text-text-muted">{u.email}</span></span>
                    </span>
                  </Td>
                  <Td className="text-text-2">{ROLES[u.role]?.label ?? u.role}</Td>
                  <Td>{u.disabled ? <StatusPill>Disabled</StatusPill> : u.locked_until ? <StatusPill tone="danger">Locked until {new Date(u.locked_until).toLocaleTimeString('en-US', { hour: 'numeric', minute: '2-digit' })}</StatusPill> : u.approved ? <StatusPill tone="success">Approved</StatusPill> : <StatusPill tone="warning">Waiting for approval</StatusPill>}</Td>
                  <Td className="text-text-2">{u.mfa_enabled ? 'On' : 'Off'}</Td>
                  <Td className="whitespace-nowrap text-text-2">{u.last_login ? formatDate(u.last_login) : 'Never'}</Td>
                  <Td>
                    <span className="flex items-center justify-end gap-1">
                      {u.locked_until && !u.disabled && <Button size="sm" variant="primary" disabled={busy} onClick={() => change(`${u.id}/unlock`, { method: 'PATCH' }, `${nameOf(u)} can sign in again.`)}><LockOpen /> Unlock</Button>}
                      {!u.approved && !u.disabled && <Button size="sm" variant="primary" disabled={busy} onClick={() => change(`${u.id}/approve`, { method: 'PATCH' }, `${nameOf(u)} can sign in now.`)}><Check /> Approve</Button>}
                      <KebabMenu size="sm" label={`Actions for ${nameOf(u)}`} items={[
                        // The Super Admin changes their own password in Settings
                        ...(u.role !== 'superadmin' ? [{ label: 'Set a temporary password', icon: KeyRound, onSelect: () => setDialog({ kind: 'password', user: u }) }] : []),
                        { label: 'Reset authenticator', icon: ShieldOff, disabled: !u.mfa_enabled, onSelect: () => setDialog({ kind: 'authenticator', user: u }) },
                        ...(u.role !== 'superadmin' ? [
                          u.disabled
                            ? { label: 'Enable account', icon: UserCheck, onSelect: () => { change(`${u.id}/enable`, { method: 'PATCH' }, `Account of ${nameOf(u)} was enabled.`); } }
                            : { label: 'Disable account', icon: Ban, onSelect: () => setDialog({ kind: 'disable', user: u }) },
                          { label: 'Delete account', icon: UserX, danger: true, onSelect: () => setDialog({ kind: 'delete', user: u }) },
                        ] : []),
                      ]} />
                    </span>
                  </Td>
                </Tr>
              ))}
            </tbody>
          </Table>
        )}
      </Card>

      {dialog?.kind === 'password' && (
        <Modal size="sm" title="Set a temporary password" description={`For ${nameOf(dialog.user)}, ${dialog.user.email}`} onClose={close}
          footer={<><Button onClick={close}>Cancel</Button><Button type="submit" form="set-password" variant="primary" disabled={busy || !!passwordError(next)}>Save password</Button></>}>
          <form id="set-password" className="flex flex-col gap-3" onSubmit={e => {
            e.preventDefault();
            if (!passwordError(next)) change(`${dialog.user.id}/reset-password`, { method: 'PATCH', body: JSON.stringify({ newPassword: next }) }, `Password of ${nameOf(dialog.user)} was changed.`);
          }}>
            <PasswordInput data-autofocus label="Temporary password" autoComplete="new-password" value={next} onChange={e => setNext(e.target.value)} />
            <PasswordChecklist value={next} />
            <p className="text-13 text-text-muted">The user is signed out everywhere and must choose a new password at the next sign in.</p>
          </form>
        </Modal>
      )}
      {dialog?.kind === 'authenticator' && (
        <ConfirmDialog busy={busy} title="Reset the authenticator?" confirmLabel="Reset authenticator" onCancel={close}
          message={`The old authenticator stops working. At the next sign in, ${nameOf(dialog.user)} can set up a new one or continue without it. Use this for a lost phone.`}
          onConfirm={() => change(`${dialog.user.id}/reset-mfa`, { method: 'PATCH' }, `Authenticator of ${nameOf(dialog.user)} was reset.`)} />
      )}
      {dialog?.kind === 'disable' && (
        <ConfirmDialog danger busy={busy} title="Disable this account?" confirmLabel="Disable account" onCancel={close}
          message={`${nameOf(dialog.user)} is signed out and cannot sign in until you enable the account again. Patient records and booked appointments stay.`}
          onConfirm={() => change(`${dialog.user.id}/disable`, { method: 'PATCH' }, `Account of ${nameOf(dialog.user)} was disabled.`)} />
      )}
      {dialog?.kind === 'delete' && (
        <ConfirmDialog danger busy={busy} title="Delete this account?" confirmLabel="Delete account" onCancel={close}
          message={`The account of ${nameOf(dialog.user)} will be deleted. This cannot be undone.`}
          onConfirm={() => change(dialog.user.id, { method: 'DELETE' }, `Account of ${nameOf(dialog.user)} was deleted.`)} />
      )}
    </>
  );
}

function GoogleAccess() {
  const { items: emails, failed, load } = useList<GoogleEmail>('/api/auth/google-whitelist');
  const { busy, run } = useAction();
  const [email, setEmail] = useState('');
  const [role, setRole] = useState('staff');
  const [error, setError] = useState('');
  const [removing, setRemoving] = useState<string | null>(null);

  const add = async (e: FormEvent) => {
    e.preventDefault();
    const value = email.trim().toLowerCase();
    if (!/^\S+@\S+\.\S+$/.test(value)) { setError('Enter a full email address'); return; }
    if (emails!.some(e => e.email === value)) { setError('This address is already in the list'); return; }
    if (await run(() => api('/api/auth/google-whitelist', { method: 'POST', body: JSON.stringify({ email: value, role }) }), `${value} was added.`)) { setEmail(''); load(); }
  };

  return (
    <div className="max-w-[560px]">
      <Heading title="Google sign in" note="Only these addresses can use Continue with Google. The role is given to a new account at its first sign in." />
      <Card>
        {failed ? <LoadError what="the list" onRetry={load} /> : !emails ? <RowsSkeleton rows={3} /> : <>
          <form onSubmit={add} className="flex items-start gap-2 border-b border-border p-4">
            <Input type="text" inputMode="email" aria-label="Email address" placeholder="name@gmail.com" className="flex-1" value={email} error={error} onChange={e => { setEmail(e.target.value); setError(''); }} />
            <Select aria-label="Role for a new account" className="w-28" value={role} onChange={e => setRole(e.target.value)}>
              <option value="staff">{ROLES.staff.label}</option>
              <option value="admin">{ROLES.admin.label}</option>
            </Select>
            <Button type="submit" disabled={busy || !email.trim()}><Plus /> Add</Button>
          </form>
          {!emails.length ? <EmptyState icon={Mail} title="No addresses" message="Google sign in is off until you add one." /> : (
            <ul>
              {emails.map(e => (
                <li key={e.email} className="flex items-center gap-2 border-b border-border-subtle px-4 py-2 last:border-b-0">
                  <span className="min-w-0 flex-1 truncate">{e.email}</span>
                  <span className="text-13 text-text-muted">{ROLES[e.role]?.label ?? e.role}</span>
                  <IconButton size="sm" label={`Remove ${e.email}`} disabled={busy} onClick={() => setRemoving(e.email)}><X /></IconButton>
                </li>
              ))}
            </ul>
          )}
        </>}
      </Card>
      {removing && (
        <ConfirmDialog danger busy={busy} title="Remove this address?" confirmLabel="Remove" message={`${removing} can no longer use Continue with Google. An existing account stays. To block it, disable it under Accounts.`} onCancel={() => setRemoving(null)}
          onConfirm={async () => { if (await run(() => api(`/api/auth/google-whitelist/${encodeURIComponent(removing)}`, { method: 'DELETE' }), `${removing} was removed.`)) load(); setRemoving(null); }} />
      )}
    </div>
  );
}

function AppointmentHistory() {
  const { items: log, failed, load } = useList<StatusLogEntry>('/api/admin/appointment-audit/status-log');
  const pill = (status: string) => <StatusPill tone={STATUSES[status]?.tone}>{STATUSES[status]?.label ?? status}</StatusPill>;
  return (
    <>
      <Heading title="Appointment changes" note="The latest 200 status changes" action={<Button onClick={load}>Refresh</Button>} />
      <Card>
        {failed ? <LoadError what="appointment changes" onRetry={load} /> : !log ? <RowsSkeleton />
          : !log.length ? <EmptyState icon={ClipboardList} title="No changes yet" message="Status changes of appointments appear here." /> : (
            <Table className="min-w-[760px]">
              <thead><tr><Th>Time</Th><Th>Patient</Th><Th>From</Th><Th>To</Th><Th>Changed by</Th></tr></thead>
              <tbody>
                {log.map(l => (
                  <Tr key={l.id}>
                    <Td className="whitespace-nowrap text-13 text-text-3">{formatDateTime(l.changed_at)}</Td>
                    <Td className="font-medium"><span title={l.patient_name}>{formatName(l.patient_name)}</span></Td>
                    <Td>{l.old_status && l.old_status !== 'none' ? pill(l.old_status) : '—'}</Td>
                    <Td>{pill(l.new_status)}</Td>
                    <Td className="text-text-2">{l.changed_by || 'System'}{l.change_reason && <span className="block text-12 text-text-muted">{l.change_reason}</span>}</Td>
                  </Tr>
                ))}
              </tbody>
            </Table>
          )}
      </Card>
    </>
  );
}

function FaqEntries() {
  const { items: entries, failed, load } = useList<FaqEntry>('/api/faq?limit=100');
  const { busy, run } = useAction();
  const [form, setForm] = useState<Omit<FaqEntry, 'id'> & { id?: string } | null>(null);
  const [deleting, setDeleting] = useState<FaqEntry | null>(null);
  useUnsaved('faq', useChanged(form));
  const closeForm = () => askUnsaved(() => setForm(null), 'faq');

  const save = async (e: FormEvent) => {
    e.preventDefault();
    const { id, ...fields } = form!;
    const saved = await run(() => api(id ? `/api/faq/${id}` : '/api/faq', { method: id ? 'PUT' : 'POST', body: JSON.stringify({ ...fields, ...(id ? { is_active: true } : {}), is_draft: false }) }), 'The question was saved.');
    if (saved) { setForm(null); load(); }
  };

  return (
    <>
      <Heading title="FAQ entries" note={entries && plural(entries.length, 'question')}
        action={<Button variant="primary" disabled={!entries} onClick={() => setForm({ category: '', question: '', answer: '', sort_order: entries!.length + 1 })}><Plus /> Add question</Button>} />
      <Card>
        {failed ? <LoadError what="FAQ entries" onRetry={load} /> : !entries ? <RowsSkeleton />
          : !entries.length ? <EmptyState icon={BookOpen} title="No questions yet" /> : (
            <ul>
              {entries.map(f => (
                <li key={f.id} className="flex items-start gap-3 border-b border-border-subtle px-5 py-3 last:border-b-0">
                  <div className="min-w-0 flex-1">
                    <p className="text-12 text-text-muted">{f.category}</p>
                    <p className="font-medium">{f.question}</p>
                    <p className="line-clamp-2 text-13 text-text-3">{f.answer}</p>
                  </div>
                  <KebabMenu size="sm" label={`Actions for ${f.question}`} items={[
                    { label: 'Edit', icon: Pencil, onSelect: () => setForm({ id: f.id, category: f.category, question: f.question, answer: f.answer, sort_order: f.sort_order }) },
                    { label: 'Delete', icon: Trash2, danger: true, onSelect: () => setDeleting(f) },
                  ]} />
                </li>
              ))}
            </ul>
          )}
      </Card>
      {form && (
        <Modal title={form.id ? 'Edit question' : 'Add question'} onClose={closeForm}
          footer={<><Button onClick={closeForm}>Cancel</Button><Button type="submit" form="faq-form" variant="primary" disabled={busy}>Save</Button></>}>
          <form id="faq-form" onSubmit={save} className="flex flex-col gap-4">
            <Input data-autofocus required label="Category" placeholder="Queue, Appointments, Patient records" value={form.category} onChange={e => setForm({ ...form, category: e.target.value })} />
            <Input required label="Question" value={form.question} onChange={e => setForm({ ...form, question: e.target.value })} />
            <Textarea required label="Answer" rows={5} value={form.answer} onChange={e => setForm({ ...form, answer: e.target.value })} />
          </form>
        </Modal>
      )}
      {deleting && (
        <ConfirmDialog danger busy={busy} title="Delete this question?" confirmLabel="Delete" message={deleting.question} onCancel={() => setDeleting(null)}
          onConfirm={async () => { if (await run(() => api(`/api/faq/${deleting.id}`, { method: 'DELETE' }), 'The question was deleted.')) load(); setDeleting(null); }} />
      )}
    </>
  );
}

/** Super Admin only. Covers the whole app until it is closed. */
export default function AdminPanel({ onClose, onPatientsChanged }: { onClose: () => void; onPatientsChanged: () => void }) {
  const [tab, setTab] = useState<'users' | 'archive' | 'google' | 'appointments' | 'faq'>('users');
  const { panelRef, onKeyDown } = useDialog(onClose);
  return (
    <div ref={panelRef} role="dialog" aria-modal="true" aria-label="Admin panel" tabIndex={-1} onKeyDown={onKeyDown}
      className="fade-in fixed inset-0 z-50 flex flex-col bg-bg text-14 text-text outline-none">
      <div className="shrink-0 border-b border-border bg-surface px-4 md:px-6">
        <div className="flex h-14 items-center gap-3">
          <h1 className="flex-1 text-16 font-semibold">Admin panel</h1>
          <IconButton label="Close" onClick={onClose}><X /></IconButton>
        </div>
        <Tabs variant="underline" label="Admin sections" value={tab} onChange={setTab} className="-mb-px" items={[
          { id: 'users', label: 'Accounts' },
          { id: 'archive', label: 'Archived patients' },
          { id: 'google', label: 'Google sign in' },
          { id: 'appointments', label: 'Appointment changes' },
          { id: 'faq', label: 'FAQ entries' },
        ]} />
      </div>
      <div className="min-h-0 flex-1 overflow-y-auto p-4 md:p-6">
        <div className="mx-auto max-w-[1080px]">
          {tab === 'users' && <Users />}
          {tab === 'archive' && <><Heading title="Archived patients" note="Hidden from staff and doctors until restored" /><ArchivedPatients onChanged={onPatientsChanged} /></>}
          {tab === 'google' && <GoogleAccess />}
          {tab === 'appointments' && <AppointmentHistory />}
          {tab === 'faq' && <FaqEntries />}
        </div>
      </div>
    </div>
  );
}
