import { useEffect, useState } from 'react';
import { Search } from 'lucide-react';
import { useChanged, useUnsaved } from '../hooks/useUnsaved';
import { api } from '../lib/api';
import { formatDate, formatTime, localDay, plural } from '../lib/format';
import { isSunday, type ScheduleBlock } from '../lib/schedule';
import { searchPatients } from '../lib/search';
import { askUnsaved } from '../lib/unsaved';
import ConfirmLink from './ConfirmLink';
import { Button, DatePicker, Input, Label, Modal, Notice, Select, Spinner, Tabs, Textarea } from './ui';

interface Props {
  patientId?: string;
  patientName?: string;
  defaultDate?: string;
  /** An appointment to move. Only its date, time and doctor can be changed here. */
  moving?: { id: string; date: string; time: string | null; doctorId: string | null };
  onClose: () => void;
  onSaved: (date: string) => void;
}

interface PatientOption { id: string; full_name: string; }
interface Doctor { id: string; name: string; display_name: string | null; }
interface Booked { visits: number; skipped: { date: string; reason: string }[]; }
interface Slot { time: string; available: boolean; past: boolean; appointment_count: number; }

type Frequency = 'once' | 'weekly' | 'monthly' | 'yearly';

const FREQUENCIES: { id: Frequency; label: string; unit: string }[] = [
  { id: 'once', label: 'One-time', unit: '' },
  { id: 'weekly', label: 'Weekly', unit: 'weeks' },
  { id: 'monthly', label: 'Monthly', unit: 'months' },
  { id: 'yearly', label: 'Yearly', unit: 'years' },
];

/** The day asked for, or today when it is in the past; a Sunday moves to Monday */
function firstOpenDay(wanted?: string): string {
  const today = localDay();
  const day = wanted && wanted >= today ? wanted : today;
  if (!isSunday(day)) return day;
  const next = new Date(`${day}T12:00:00`);
  next.setDate(next.getDate() + 1);
  return localDay(next);
}

export default function AppointmentModal({ patientId, patientName, defaultDate, moving, onClose, onSaved }: Props) {
  const [form, setForm] = useState({
    title: 'Follow-up Consultation', date: firstOpenDay(moving?.date ?? defaultDate), time: moving ? moving.time?.slice(0, 5) ?? '' : '09:00',
    frequency: 'once' as Frequency, every: 1, endDate: '', notes: '',
  });
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [saving, setSaving] = useState(false);
  const [booked, setBooked] = useState<Booked | null>(null);
  const [confirmLink, setConfirmLink] = useState<string | null>(null);

  const [patients, setPatients] = useState<PatientOption[]>([]);
  const [search, setSearch] = useState(patientName ?? '');
  const [patient, setPatient] = useState<PatientOption | null>(patientId ? { id: patientId, full_name: patientName ?? '' } : null);
  const [listOpen, setListOpen] = useState(false);

  const [doctors, setDoctors] = useState<Doctor[]>([]);
  const [doctorId, setDoctorId] = useState('');
  const [blocks, setBlocks] = useState<ScheduleBlock[]>([]);
  const [slots, setSlots] = useState<Slot[]>([]);
  const [slotsLoading, setSlotsLoading] = useState(false);

  useEffect(() => {
    if (!patientId) api('/api/patients').then(setPatients).catch(() => setErrors({ patient: 'Could not load the patient list.' }));
  }, [patientId]);

  useEffect(() => {
    api('/api/doctors')
      .then((list: Doctor[]) => { setDoctors(list); setDoctorId(list.length === 1 ? list[0].id : list.find(d => d.id === moving?.doctorId)?.id ?? ''); })
      .catch(() => { /* the time field works without the schedule */ });
  }, []);

  useEffect(() => {
    setBlocks([]);
    if (doctorId) api(`/api/schedule-blocks?doctor_id=${doctorId}`).then(setBlocks).catch(() => { /* the slot check below still reports a blocked day */ });
  }, [doctorId]);

  useEffect(() => {
    setSlots([]);
    if (!doctorId || !form.date) return;
    let current = true;
    setSlotsLoading(true);
    api(`/api/available-slots?doctor_id=${doctorId}&date=${form.date}`)
      .then((data: { slots?: Slot[] }) => {
        if (!current) return;
        const list = data.slots ?? [];
        setSlots(list);
        // A time that is not free on this day is cleared
        if (list.length) setForm(f => (list.some(s => s.time === f.time && s.available) ? f : { ...f, time: '' }));
      })
      .catch(() => { /* falls back to the time field */ })
      .finally(() => { if (current) setSlotsLoading(false); });
    return () => { current = false; };
  }, [doctorId, form.date]);

  // The other fields are choices, quick to select again
  useUnsaved('appointment', useChanged(booked || confirmLink ? null : [form.title, form.notes]));
  const close = () => askUnsaved(onClose, 'appointment');

  const set = (patch: Partial<typeof form>) => {
    setForm(f => ({ ...f, ...patch }));
    setErrors(e => Object.fromEntries(Object.entries(e).filter(([key]) => !(key in patch))));
  };

  const closedReason = (day: string): string | null => {
    if (day < localDay()) return 'in the past';
    if (isSunday(day)) return 'closed on Sundays';
    const block = blocks.find(b => localDay(b.block_date) === day);
    return block ? `blocked${block.reason ? `: ${block.reason}` : ''}` : null;
  };
  const closed = closedReason(form.date);
  const matches = searchPatients(patients, search).slice(0, 8);

  const save = async () => {
    const found: Record<string, string> = {};
    if (!patient) found.patient = 'Select a patient from the list.';
    if (doctors.length > 1 && !doctorId) found.doctor = 'Select a doctor.';
    if (closed) found.date = `This date cannot be booked: ${closed}.`;
    if (!form.title.trim()) found.title = 'Title is required.';
    if (slots.length && !form.time) found.time = slots.some(s => s.available) ? 'Choose a time.' : 'No times are left on this day. Choose another date.';
    if (form.frequency !== 'once' && form.endDate && form.endDate <= form.date) found.endDate = 'The end date must be after the appointment.';
    setErrors(found);
    if (Object.keys(found).length) return;

    setSaving(true);
    try {
      if (moving) {
        await api(`/api/appointments/${moving.id}/reschedule`, { method: 'POST', body: JSON.stringify({ date: form.date, time: form.time || null, doctor_id: doctorId || null }) });
        onSaved(form.date);
        onClose();
        return;
      }
      const result = await api('/api/appointments', {
        method: 'POST',
        body: JSON.stringify({
          patient_id: patient!.id,
          doctor_id: doctorId || null,
          title: form.title.trim(),
          notes: form.notes.trim() || null,
          appointment_date: form.date,
          appointment_time: form.time || null,
          frequency: form.frequency,
          frequency_every: form.every,
          end_date: form.frequency !== 'once' && form.endDate ? form.endDate : null,
        }),
      });
      onSaved(form.date);
      if (result.confirm_link) setConfirmLink(result.confirm_link);
      else if (result.skipped?.length) setBooked(result);
      else onClose();
    } catch (err) { setErrors({ general: (err as Error).message }); }
    finally { setSaving(false); }
  };

  if (confirmLink) return <ConfirmLink link={confirmLink} onClose={onClose} />;

  if (booked) return (
    <Modal title={`${plural(booked.visits, 'visit')} booked, ${booked.skipped.length} skipped`} description="Book the skipped dates on another day if they are needed." onClose={onClose}
      footer={<Button data-autofocus variant="primary" onClick={onClose}>Done</Button>}>
      <ul>
        {booked.skipped.map(s => (
          <li key={s.date} className="flex gap-3 border-b border-border-subtle py-2 last:border-b-0">
            <span className="w-28 shrink-0 font-medium">{formatDate(s.date)}</span><span className="text-text-3">{s.reason}</span>
          </li>
        ))}
      </ul>
    </Modal>
  );

  return (
    <Modal title={moving ? 'Reschedule appointment' : 'Book appointment'} onClose={close}
      description={moving ? `${patientName}, now ${formatDate(moving.date)}${moving.time ? ` at ${formatTime(moving.time)}` : ''}` : patientId ? patientName : undefined}
      footer={<>
        <Button onClick={close} disabled={saving}>Cancel</Button>
        <Button variant="primary" onClick={save} disabled={saving}>{saving ? 'Saving…' : moving ? 'Save new time' : 'Book appointment'}</Button>
      </>}>
      <div className="flex flex-col gap-4">
        {errors.general && <Notice tone="danger">{errors.general}</Notice>}

        {!patientId && (
          <div className="relative">
            <Search aria-hidden className="absolute left-3 top-[38px] z-10 size-4 text-text-muted" />
            <Input data-autofocus label="Patient" placeholder="Search by name" autoComplete="off" value={search} error={errors.patient} inputClassName="pl-9"
              onChange={e => { setSearch(e.target.value); setPatient(null); setListOpen(true); setErrors(({ patient: _, ...rest }) => rest); }}
              onFocus={() => setListOpen(true)} onBlur={e => { if (!e.relatedTarget?.closest('[data-patient-list]')) setListOpen(false); }} />
            {listOpen && !patient && matches.length > 0 && (
              <ul data-patient-list aria-label="Matching patients" className="absolute top-[64px] z-20 max-h-56 w-full overflow-y-auto rounded-panel border border-border bg-surface p-1 shadow-pop">
                {matches.map(p => (
                  <li key={p.id}>
                    <button type="button" onClick={() => { setPatient(p); setSearch(p.full_name); setListOpen(false); }}
                      className="w-full cursor-pointer rounded-control px-2.5 py-2 text-left text-14 hover:bg-muted-bg focus-visible:-outline-offset-2">{p.full_name}</button>
                  </li>
                ))}
              </ul>
            )}
          </div>
        )}

        {!moving && <Input label="Title" value={form.title} error={errors.title} onChange={e => set({ title: e.target.value })} />}
        {doctors.length > 1 && (
          <Select label="Doctor" value={doctorId} error={errors.doctor}
            onChange={e => { setDoctorId(e.target.value); setErrors(({ doctor: _, ...rest }) => rest); }} hint={doctorId ? undefined : 'Select a doctor to see the free times.'}>
            <option value="">Select a doctor</option>
            {doctors.map(d => <option key={d.id} value={d.id}>{d.display_name || d.name}</option>)}
          </Select>
        )}
        <DatePicker label="Date" value={form.date} onChange={date => { set({ date }); setErrors(({ time: _, ...rest }) => rest); }} disabledReason={closedReason} error={errors.date} />

        {slotsLoading ? <p role="status" className="flex items-center gap-2 text-13 text-text-muted"><Spinner /> Loading free times</p>
          : closed ? <p className="text-13 text-text-muted">Choose an open date to see the free times.</p>
          : slots.length ? (
            <div role="group" aria-label="Time" className="flex flex-col gap-1.5">
              <Label>Time</Label>
              <div className="flex flex-wrap gap-2">
                {slots.map(s => {
                  const selected = form.time === s.time;
                  return (
                    <button key={s.time} type="button" disabled={!s.available} aria-pressed={selected} onClick={() => set({ time: s.time })}
                      title={s.available ? (s.appointment_count ? `${s.appointment_count} booked` : undefined) : s.past ? 'Already passed' : 'Fully booked'}
                      className={`h-[30px] rounded-full border px-3 text-13 font-medium transition-colors duration-150 ease-out disabled:cursor-not-allowed
                        ${selected ? 'border-accent bg-accent text-on-accent' : s.available ? 'cursor-pointer border-border hover:border-accent hover:bg-accent-soft' : 'border-border-subtle text-text-muted line-through opacity-60'}`}>
                      {formatTime(s.time)}
                    </button>
                  );
                })}
              </div>
              {errors.time && <p role="alert" className="text-12 text-danger-text">{errors.time}</p>}
            </div>
          ) : <Input label="Time" type="time" value={form.time} onChange={e => set({ time: e.target.value })} hint={doctorId ? 'No schedule is set for this day, so any time can be booked.' : undefined} />}

        {moving ? <p className="text-13 text-text-muted">Only this visit moves. The patient gets no message about the change, so tell them the new time.</p> : (
          <div className="flex flex-col gap-1.5">
            <Label>Repeat</Label>
            <Tabs label="Repeat" items={FREQUENCIES} value={form.frequency} onChange={frequency => set({ frequency })} />
          </div>
        )}
        {form.frequency !== 'once' && (
          <div className="grid grid-cols-2 gap-3">
            <Input type="number" min={1} max={52} label={`Every (${FREQUENCIES.find(f => f.id === form.frequency)!.unit})`} value={form.every}
              onChange={e => set({ every: Math.max(1, parseInt(e.target.value) || 1) })} />
            <Input type="date" label="End date (optional)" min={form.date} value={form.endDate} error={errors.endDate} onChange={e => set({ endDate: e.target.value })} />
          </div>
        )}
        {form.frequency !== 'once' && !form.endDate && <p className="text-12 text-text-muted">Without an end date, visits are booked for one year.</p>}
        {!moving && <Textarea label="Notes (optional)" rows={2} value={form.notes} onChange={e => set({ notes: e.target.value })} />}
      </div>
    </Modal>
  );
}
