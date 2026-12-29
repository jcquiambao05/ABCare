import { useCallback, useEffect, useMemo, useState } from 'react';
import { Bell, CalendarClock, CalendarDays, CheckCircle2, ChevronLeft, ChevronRight, Link2, List, Plus, XCircle } from 'lucide-react';
import { toast } from '../hooks/useToast';
import { api } from '../lib/api';
import { formatDate, formatName, formatTime, localDay, photoUrl, plural, surnameOf } from '../lib/format';
import { isSunday, monthKey, type ScheduleBlock } from '../lib/schedule';
import AppointmentModal from './AppointmentModal';
import ConfirmLink from './ConfirmLink';
import DoctorSchedulePanel from './DoctorSchedulePanel';
import { Avatar, Button, Card, ConfirmDialog, EmptyState, FIELD, IconButton, KebabMenu, LoadError, Modal, RowsSkeleton, StatusPill, Tabs, type MenuItem, type StatusTone } from './ui';

interface Appointment {
  id: string;
  patient_id: string;
  doctor_id: string | null;
  patient_name: string;
  patient_phone: string | null;
  profile_photo_path: string | null;
  title: string;
  notes: string | null;
  appointment_date: string; // "2026-12-21"
  appointment_time: string | null;
  series_id: string | null;
  frequency: string;
  frequency_every: number;
  status: string;
  sms_sent: boolean;
}

const WEEKDAYS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
const MONTHS = Array.from({ length: 12 }, (_, i) => new Date(2026, i, 1).toLocaleDateString('en-US', { month: 'long' }));

const STATUS: Record<string, { label: string; tone: StatusTone; chip: string }> = {
  confirmed: { label: 'Confirmed', tone: 'success', chip: 'bg-success-bg text-success-text' },
  pending: { label: 'Pending', tone: 'warning', chip: 'bg-warning-bg text-warning-text' },
  attended: { label: 'Attended', tone: 'info', chip: 'bg-info-bg text-info-text' },
  no_show: { label: 'No-show', tone: 'danger', chip: 'bg-danger-bg text-danger-text' },
};
const statusOf = (a: Appointment) => STATUS[a.status] ?? { label: a.status, tone: 'neutral' as const, chip: 'bg-muted-bg text-text-3' };

const repeats = (a: Appointment): string | null => {
  const unit = { weekly: 'week', monthly: 'month', yearly: 'year' }[a.frequency];
  return unit ? `Every ${a.frequency_every > 1 ? `${a.frequency_every} ${unit}s` : unit}` : null;
};

function MonthList({ title, appointments, onClose }: { title: string; appointments: Appointment[]; onClose: () => void }) {
  const [tab, setTab] = useState<'confirmed' | 'pending' | 'no_show'>('confirmed');
  const groups = {
    confirmed: appointments.filter(a => a.status === 'confirmed' || a.status === 'attended'),
    pending: appointments.filter(a => a.status === 'pending'),
    no_show: appointments.filter(a => a.status === 'no_show'),
  };
  return (
    <Modal size="lg" title={title} onClose={onClose}>
      <Tabs label="Appointment status" value={tab} onChange={setTab} items={[
        { id: 'confirmed', label: 'Confirmed', count: groups.confirmed.length },
        { id: 'pending', label: 'Pending', count: groups.pending.length },
        { id: 'no_show', label: 'No-show', count: groups.no_show.length },
      ]} />
      {!groups[tab].length ? <EmptyState icon={CalendarDays} title="No appointments here this month" /> : (
        <ul className="mt-3">
          {groups[tab].map(a => (
            <li key={a.id} className="flex items-center gap-3 border-b border-border-subtle py-3 last:border-b-0">
              <span className="w-24 shrink-0 text-13 text-text-2">{formatDate(a.appointment_date).replace(/, \d+$/, '')}<span className="block text-12 text-text-muted">{formatTime(a.appointment_time)}</span></span>
              <Avatar name={a.patient_name} src={photoUrl(a.profile_photo_path)} />
              <span className="min-w-0 flex-1"><span className="block truncate font-medium">{formatName(a.patient_name)}</span><span className="block truncate text-12 text-text-muted">{a.title}</span></span>
              <StatusPill tone={statusOf(a).tone}>{statusOf(a).label}</StatusPill>
            </li>
          ))}
        </ul>
      )}
    </Modal>
  );
}

export default function CalendarPage({ role }: { role: string | null }) {
  const today = localDay();
  const [month, setMonth] = useState(() => new Date(new Date().getFullYear(), new Date().getMonth(), 1));
  const [selected, setSelected] = useState<string | null>(today);
  const [appointments, setAppointments] = useState<Appointment[] | null>(null);
  const [blocks, setBlocks] = useState<Map<string, string | null>>(new Map());
  const [failed, setFailed] = useState(false);
  const [view, setView] = useState<'calendar' | 'schedule'>('calendar');
  const [dialog, setDialog] = useState<'book' | 'list' | 'reminders' | null>(null);
  const [cancelling, setCancelling] = useState<{ appointment: Appointment; following: boolean } | null>(null);
  const [moving, setMoving] = useState<Appointment | null>(null);
  const [link, setLink] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const canManage = role === 'admin' || role === 'superadmin';
  const key = monthKey(month);
  const monthName = month.toLocaleDateString('en-US', { month: 'long', year: 'numeric' });

  const load = useCallback(async () => {
    try {
      setAppointments(await api(`/api/appointments?month=${key}`));
      setFailed(false);
    } catch { setFailed(true); }
  }, [key]);

  // The doctor's own blocked days. For everyone else, a day is closed only when every doctor blocked it.
  const loadBlocks = useCallback(async () => {
    try {
      const lists: ScheduleBlock[][] = role === 'admin'
        ? [await api('/api/schedule-blocks')]
        : await Promise.all((await api('/api/doctors')).map((d: { id: string }) => api(`/api/schedule-blocks?doctor_id=${d.id}`)));
      const days = lists.map(list => new Map(list.map(b => [localDay(b.block_date), b.reason])));
      setBlocks(new Map([...(days[0] ?? [])].filter(([day]) => days.every(d => d.has(day)))));
    } catch { /* the booking form checks the day again */ }
  }, [role]);

  useEffect(() => { setAppointments(null); load(); }, [load]);
  useEffect(() => { loadBlocks(); }, [loadBlocks, view]);
  useEffect(() => {
    window.addEventListener('focus', load);
    return () => window.removeEventListener('focus', load);
  }, [load]);

  const showMonth = (year: number, monthIndex: number) => {
    const next = new Date(year, monthIndex, 1);
    setMonth(next);
    setSelected(monthKey(next) === today.slice(0, 7) ? today : null);
  };

  /** Shows the day an appointment was moved to */
  const showMoved = (date: string) => {
    toast.success(`Appointment moved to ${formatDate(date)}.`);
    if (date.slice(0, 7) === key) load();
    else setMonth(new Date(Number(date.slice(0, 4)), Number(date.slice(5, 7)) - 1, 1)); // loads that month
    setSelected(date);
  };

  const byDay = useMemo(() => {
    const map = new Map<string, Appointment[]>();
    for (const a of appointments ?? []) map.set(a.appointment_date, [...(map.get(a.appointment_date) ?? []), a]);
    return map;
  }, [appointments]);

  const closedReason = (day: string): string | null =>
    isSunday(day) ? 'Closed' : blocks.has(day) ? blocks.get(day) || 'Unavailable' : null;

  const act = async (request: () => Promise<void>) => {
    setBusy(true);
    try { await request(); }
    catch (err) { toast.error((err as Error).message); }
    finally { setBusy(false); setCancelling(null); setDialog(null); }
  };

  const attend = (a: Appointment) => act(async () => {
    await api(`/api/appointments/${a.id}/attend`, { method: 'PATCH', body: '{}' });
    toast.success('Appointment marked as attended.');
    await load();
  });
  const arrive = (a: Appointment) => act(async () => {
    const { queued } = await api(`/api/appointments/${a.id}/arrive`, { method: 'POST', body: '{}' });
    toast.success(`${formatName(a.patient_name)} ${queued ? 'was added to the queue.' : 'is already in the queue.'}`);
    await load();
  });
  const cancel = (a: Appointment, following: boolean) => act(async () => {
    const { cancelled } = await api(`/api/appointments/${a.id}${following ? '?following=true' : ''}`, { method: 'DELETE' });
    toast.success(following ? `${plural(cancelled, 'appointment')} cancelled.` : 'Appointment cancelled.');
    await load();
  });
  const newLink = (a: Appointment) => act(async () => {
    const result = await api(`/api/appointments/${a.id}/resend-token`, { method: 'POST', body: '{}' });
    if (result.confirm_link) setLink(result.confirm_link);
  });
  const sendReminders = () => act(async () => {
    const r = await api('/api/appointments/send-reminders', { method: 'POST', body: '{}' });
    const summary = `${plural(r.sent, 'reminder')} sent for ${formatDate(r.targetDate)}.`;
    if (r.failed) toast.warn(`${summary} ${r.failed} failed.`);
    else toast.success(summary);
  });

  const dayList = selected ? byDay.get(selected) ?? [] : [];
  const selectedClosed = selected ? closedReason(selected) : null;
  const days = new Date(month.getFullYear(), month.getMonth() + 1, 0).getDate();
  const thisYear = new Date().getFullYear();
  const years = [...new Set([month.getFullYear(), ...Array.from({ length: 7 }, (_, i) => thisYear - 3 + i)])].sort();
  const select = `${FIELD} h-9 w-auto! cursor-pointer border-border text-13`;

  return (
    <div className="flex-1 overflow-y-auto p-4 md:p-6">
      <div className="mb-4 flex flex-wrap items-center gap-2">
        <div className="mr-auto">
          <h1 className="text-24 font-semibold">Appointments</h1>
          <p className="text-13 text-text-muted">{appointments ? `${plural(appointments.length, 'appointment')} in ${monthName}` : `Loading ${monthName}`}</p>
        </div>
        {canManage && <Tabs label="View" value={view} onChange={setView} items={[{ id: 'calendar', label: 'Calendar' }, { id: 'schedule', label: 'Schedule' }]} />}
        <Button variant="primary" onClick={() => setDialog('book')}><Plus /> New appointment</Button>
        <KebabMenu label="Appointment actions" variant="secondary" items={[
          { label: 'List this month', icon: List, onSelect: () => setDialog('list') },
          ...(canManage ? [{ label: 'Send SMS reminders', icon: Bell, onSelect: () => setDialog('reminders') }] : []),
        ]} />
      </div>

      {view === 'schedule' && canManage ? <DoctorSchedulePanel /> : (
        <div className="grid grid-cols-1 items-start gap-4 lg:grid-cols-[minmax(0,1fr)_320px]">
          <Card className="overflow-hidden">
            <div className="flex flex-wrap items-center gap-2 border-b border-border px-4 py-3">
              <h2 aria-live="polite" className="mr-auto text-15 font-semibold">{monthName}</h2>
              <select aria-label="Month" value={month.getMonth()} onChange={e => showMonth(month.getFullYear(), Number(e.target.value))} className={select}>
                {MONTHS.map((m, i) => <option key={m} value={i}>{m}</option>)}
              </select>
              <select aria-label="Year" value={month.getFullYear()} onChange={e => showMonth(Number(e.target.value), month.getMonth())} className={select}>
                {years.map(y => <option key={y}>{y}</option>)}
              </select>
              <Button onClick={() => showMonth(thisYear, new Date().getMonth())}>Today</Button>
              <span className="flex">
                <IconButton label="Previous month" onClick={() => showMonth(month.getFullYear(), month.getMonth() - 1)}><ChevronLeft /></IconButton>
                <IconButton label="Next month" onClick={() => showMonth(month.getFullYear(), month.getMonth() + 1)}><ChevronRight /></IconButton>
              </span>
            </div>
            {failed && !appointments ? <LoadError what="appointments" onRetry={load} /> : (
              <div className="grid grid-cols-7 gap-px bg-border-subtle">
                {WEEKDAYS.map(d => <span key={d} aria-hidden className="bg-bg py-2 text-center text-12 font-medium text-text-muted">{d}</span>)}
                {Array.from({ length: month.getDay() }, (_, i) => <span key={`before-${i}`} className="bg-bg" />)}
                {Array.from({ length: days }, (_, i) => {
                  const day = localDay(new Date(month.getFullYear(), month.getMonth(), i + 1));
                  const list = byDay.get(day) ?? [];
                  const closed = closedReason(day);
                  return (
                    // A closed day still opens when it holds appointments, so they are never hidden
                    <button key={day} type="button" disabled={!!closed && !list.length} aria-pressed={day === selected} title={closed ?? undefined}
                      aria-label={`${formatDate(day)}, ${closed ? `${closed.toLowerCase()}, ` : ''}${plural(list.length, 'appointment')}`} onClick={() => setSelected(day)}
                      className={`flex h-20 min-w-0 flex-col items-stretch gap-1 overflow-hidden p-1.5 text-left transition-colors duration-150 ease-out focus-visible:-outline-offset-2 md:h-28
                        ${day === selected ? 'bg-accent-soft shadow-[inset_0_0_0_1px_var(--accent)]' : closed ? 'bg-bg' : 'bg-surface hover:bg-bg'}
                        ${closed && !list.length ? 'cursor-not-allowed' : 'cursor-pointer'}`}>
                      <span className={`flex size-6 shrink-0 items-center justify-center rounded-full text-13 font-medium
                        ${day === today ? 'bg-accent text-on-accent' : closed || day < today ? 'text-text-muted' : 'text-text'}`}>{i + 1}</span>
                      {closed && !list.length && <span className="truncate text-11 text-text-muted max-md:hidden">{closed}</span>}
                      {list.slice(0, list.length > 2 ? 1 : 2).map(a => (
                        <span key={a.id} className={`truncate rounded-[4px] px-1 text-11 font-medium max-md:hidden ${statusOf(a).chip}`}>
                          {a.appointment_time && `${formatTime(a.appointment_time)} `}{surnameOf(a.patient_name)}
                        </span>
                      ))}
                      {list.length > 2 && <span className="px-1 text-11 text-text-muted max-md:hidden">+{list.length - 1} more</span>}
                      {list.length > 0 && <span className="text-11 font-medium text-accent-text md:hidden">{list.length}</span>}
                    </button>
                  );
                })}
                {Array.from({ length: (7 - ((month.getDay() + days) % 7)) % 7 }, (_, i) => <span key={`after-${i}`} className="bg-bg" />)}
              </div>
            )}
            <ul aria-label="Status colors" className="flex flex-wrap gap-2 border-t border-border px-4 py-3">
              {Object.values(STATUS).map(s => <li key={s.label}><StatusPill tone={s.tone}>{s.label}</StatusPill></li>)}
            </ul>
          </Card>

          <Card>
            <div className="flex items-center gap-2 border-b border-border px-4 py-3">
              <div className="min-w-0 flex-1">
                <h2 className="text-15 font-semibold">{selected ? (selected === today ? 'Today' : new Date(`${selected}T12:00:00`).toLocaleDateString('en-US', { weekday: 'long' })) : 'Day'}</h2>
                {selected && <p className="text-13 text-text-muted">{formatDate(selected)}</p>}
              </div>
              {selected && selected >= today && !selectedClosed && <Button size="sm" onClick={() => setDialog('book')}><Plus /> Book</Button>}
            </div>
            {!selected ? <EmptyState icon={CalendarDays} title="Select a day" message="Its appointments appear here." />
              : !appointments ? <RowsSkeleton rows={2} />
              : !dayList.length ? <EmptyState icon={CalendarDays} title={selectedClosed ? `Closed: ${selectedClosed === 'Closed' ? 'Sunday' : selectedClosed}` : 'No appointments'} />
              : (
                <ul>
                  {dayList.map(a => {
                    const menu: MenuItem[] = [
                      ...(a.status === 'pending' ? [{ label: 'New confirmation link', icon: Link2, onSelect: () => { newLink(a); } }] : []),
                      ...(a.status !== 'attended' ? [{ label: 'Reschedule', icon: CalendarClock, onSelect: () => setMoving(a) }] : []),
                      { label: 'Cancel appointment', icon: XCircle, danger: true, onSelect: () => setCancelling({ appointment: a, following: false }) },
                      ...(a.series_id && (a.status === 'confirmed' || a.status === 'pending')
                        ? [{ label: 'Cancel this and later visits', icon: XCircle, danger: true, onSelect: () => setCancelling({ appointment: a, following: true }) }] : []),
                    ];
                    return (
                      <li key={a.id} className="border-b border-border-subtle px-4 py-3 last:border-b-0">
                        <div className="flex items-start gap-3">
                          <Avatar name={a.patient_name} src={photoUrl(a.profile_photo_path)} />
                          <div className="min-w-0 flex-1">
                            <p title={a.patient_name} className="truncate font-medium">{formatName(a.patient_name)}</p>
                            <p className="text-13 text-text-3">{[a.appointment_time && formatTime(a.appointment_time), a.title].filter(Boolean).join(' · ')}</p>
                            <p className="mt-1.5 flex flex-wrap items-center gap-x-2 gap-y-1 text-12 text-text-muted">
                              <StatusPill tone={statusOf(a).tone}>{statusOf(a).label}</StatusPill>
                              {[repeats(a), a.sms_sent && 'SMS sent'].filter(Boolean).join(' · ')}
                            </p>
                            {a.notes && <p className="mt-1.5 text-13 text-text-3">{a.notes}</p>}
                            {['confirmed', 'pending', 'no_show'].includes(a.status) && a.appointment_date <= today && (
                              // The queue is only for today, and the Super Admin does not manage it
                              a.appointment_date === today && role !== 'superadmin'
                                ? <Button size="sm" className="mt-2" disabled={busy} onClick={() => arrive(a)}><CheckCircle2 /> Arrived</Button>
                                : <Button size="sm" className="mt-2" disabled={busy} onClick={() => attend(a)}><CheckCircle2 /> Mark attended</Button>
                            )}
                          </div>
                          <KebabMenu size="sm" label={`Actions for ${a.patient_name}`} items={menu} />
                        </div>
                      </li>
                    );
                  })}
                </ul>
              )}
          </Card>
        </div>
      )}

      {dialog === 'book' && (
        <AppointmentModal defaultDate={view === 'calendar' && selected && !selectedClosed ? selected : undefined}
          onClose={() => setDialog(null)} onSaved={() => { load(); toast.success('Appointment saved.'); }} />
      )}
      {moving && (
        <AppointmentModal patientId={moving.patient_id} patientName={moving.patient_name} onClose={() => setMoving(null)} onSaved={showMoved}
          moving={{ id: moving.id, date: moving.appointment_date, time: moving.appointment_time, doctorId: moving.doctor_id }} />
      )}
      {dialog === 'list' && <MonthList title={`Appointments in ${monthName}`} appointments={appointments ?? []} onClose={() => setDialog(null)} />}
      {dialog === 'reminders' && (
        <ConfirmDialog busy={busy} title="Send SMS reminders?" confirmLabel="Send reminders" onCancel={() => setDialog(null)} onConfirm={sendReminders}
          message="Every patient with a confirmed appointment two days from now gets a text message, unless one was already sent." />
      )}
      {cancelling && (
        <ConfirmDialog danger busy={busy} title={cancelling.following ? 'Cancel this and later visits?' : 'Cancel this appointment?'}
          confirmLabel={cancelling.following ? 'Cancel visits' : 'Cancel appointment'} cancelLabel="Keep it"
          onCancel={() => setCancelling(null)} onConfirm={() => cancel(cancelling.appointment, cancelling.following)}
          message={`The appointment of ${cancelling.appointment.patient_name} on ${formatDate(cancelling.appointment.appointment_date)}${cancelling.following ? ' and all later visits that repeat from it' : ''} will be cancelled. This cannot be undone.`} />
      )}
      {link && <ConfirmLink link={link} onClose={() => setLink(null)} />}
    </div>
  );
}
