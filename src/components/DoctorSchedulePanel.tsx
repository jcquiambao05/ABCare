import { useCallback, useEffect, useState } from 'react';
import { CalendarOff, Trash2 } from 'lucide-react';
import { toast } from '../hooks/useToast';
import { api } from '../lib/api';
import { formatDate, localDay, plural } from '../lib/format';
import type { ScheduleBlock } from '../lib/schedule';
import { Button, Card, CardHeader, EmptyState, FIELD, IconButton, Input, LoadError, RowsSkeleton, Toggle } from './ui';

interface Schedule {
  id: string;
  day_of_week: number;
  start_time: string;
  end_time: string;
  slot_duration_minutes: number;
  max_patients_per_slot: number;
  is_active: boolean;
}

interface DayForm { enabled: boolean; start: string; end: string; minutes: number; max: number; }

const DAYS = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];
const CLINIC_DAYS = [1, 2, 3, 4, 5, 6]; // Monday to Saturday

const formOf = (s?: Schedule): DayForm => (s
  ? { enabled: s.is_active, start: s.start_time.slice(0, 5), end: s.end_time.slice(0, 5), minutes: s.slot_duration_minutes, max: s.max_patients_per_slot }
  : { enabled: false, start: '09:00', end: '17:00', minutes: 30, max: 1 });

const minutesOf = (time: string) => { const [h, m] = time.split(':').map(Number); return h * 60 + m; };
const slotsIn = (f: DayForm) => Math.max(0, Math.floor((minutesOf(f.end) - minutesOf(f.start)) / f.minutes)) || 0;

/** The signed-in doctor's weekly hours and blocked dates */
export default function DoctorSchedulePanel({ token }: { token: string }) {
  const [saved, setSaved] = useState<Schedule[] | null>(null);
  const [forms, setForms] = useState<Record<number, DayForm>>({});
  const [blocks, setBlocks] = useState<ScheduleBlock[]>([]);
  const [failed, setFailed] = useState(false);
  const [busy, setBusy] = useState(false);
  const [blockDate, setBlockDate] = useState('');
  const [blockReason, setBlockReason] = useState('');

  const load = useCallback(async () => {
    try {
      const [schedules, blocked]: [Schedule[], ScheduleBlock[]] = await Promise.all([api('/api/doctor-schedules', {}, token), api('/api/schedule-blocks', {}, token)]);
      setSaved(schedules);
      setBlocks(blocked);
      setFailed(false);
      return schedules;
    } catch { setFailed(true); return null; }
  }, [token]);

  useEffect(() => {
    load().then(list => { if (list) setForms(Object.fromEntries(CLINIC_DAYS.map(d => [d, formOf(list.find(s => s.day_of_week === d))]))); });
  }, [load]);

  const run = async (request: () => Promise<unknown>, done: string): Promise<boolean> => {
    setBusy(true);
    try { await request(); await load(); toast.success(done); return true; }
    catch (err) { toast.error((err as Error).message); return false; }
    finally { setBusy(false); }
  };

  const saveDay = (day: number) => {
    const form = forms[day];
    const existing = saved?.find(s => s.day_of_week === day);
    return run(async () => {
      if (form.enabled) {
        await api('/api/doctor-schedules', {
          method: 'POST',
          body: JSON.stringify({ day_of_week: day, start_time: form.start, end_time: form.end, slot_duration_minutes: form.minutes, max_patients_per_slot: form.max, is_active: true }),
        }, token);
      } else if (existing) await api(`/api/doctor-schedules/${existing.id}`, { method: 'DELETE' }, token);
    }, `${DAYS[day]} saved.`);
  };

  const addBlock = async () => {
    const body = JSON.stringify({ block_date: blockDate, reason: blockReason.trim() || null });
    if (await run(() => api('/api/schedule-blocks', { method: 'POST', body }, token), 'Date blocked.')) { setBlockDate(''); setBlockReason(''); }
  };

  if (!saved) return <Card>{failed ? <LoadError what="the schedule" onRetry={load} /> : <RowsSkeleton rows={6} />}</Card>;

  const field = `${FIELD} h-9 border-border text-13`;

  return (
    <div className="grid grid-cols-1 items-start gap-4 lg:grid-cols-[minmax(0,1fr)_320px]">
      <Card>
        <CardHeader title="Weekly schedule" note="Staff see these times when they book" />
        <ul className="border-t border-border">
          {CLINIC_DAYS.map(day => {
            const form = forms[day] ?? formOf();
            const set = (patch: Partial<DayForm>) => setForms(f => ({ ...f, [day]: { ...form, ...patch } }));
            const changed = JSON.stringify(form) !== JSON.stringify(formOf(saved.find(s => s.day_of_week === day)));
            const slots = slotsIn(form);
            return (
              <li key={day} className="flex min-h-[60px] flex-wrap items-center gap-x-3 gap-y-2 border-b border-border-subtle px-4 py-3 last:border-b-0">
                <Toggle checked={form.enabled} onChange={enabled => set({ enabled })} label={`Open on ${DAYS[day]}`} />
                <span className={`w-24 font-medium ${form.enabled ? '' : 'text-text-muted'}`}>{DAYS[day]}</span>
                {form.enabled ? <>
                  <span className="flex items-center gap-1.5">
                    <input type="time" aria-label={`${DAYS[day]} start`} value={form.start} onChange={e => set({ start: e.target.value })} className={`${field} w-32!`} />
                    <span aria-hidden className="text-text-muted">–</span>
                    <input type="time" aria-label={`${DAYS[day]} end`} value={form.end} onChange={e => set({ end: e.target.value })} className={`${field} w-32!`} />
                  </span>
                  <select aria-label={`${DAYS[day]} slot length`} value={form.minutes} onChange={e => set({ minutes: Number(e.target.value) })} className={`${field} w-auto! cursor-pointer`}>
                    {[15, 20, 30, 45, 60].map(n => <option key={n} value={n}>{n} min</option>)}
                  </select>
                  <select aria-label={`${DAYS[day]} patients per slot`} value={form.max} onChange={e => set({ max: Number(e.target.value) })} className={`${field} w-auto! cursor-pointer`}>
                    {[1, 2, 3, 4, 5].map(n => <option key={n} value={n}>{n} per slot</option>)}
                  </select>
                  <span className={`text-12 ${slots ? 'text-text-muted' : 'text-danger-text'}`}>{slots ? plural(slots, 'slot') : 'The end must be after the start'}</span>
                </> : <span className="text-13 text-text-muted">Closed</span>}
                {changed && <Button size="sm" variant="primary" className="ml-auto" disabled={busy || (form.enabled && !slots)} onClick={() => saveDay(day)} aria-label={`Save ${DAYS[day]}`}>Save</Button>}
              </li>
            );
          })}
        </ul>
      </Card>

      <Card>
        <CardHeader title="Blocked dates" />
        <form className="flex flex-col gap-3 border-b border-border px-5 pb-4" onSubmit={e => { e.preventDefault(); addBlock(); }}>
          <Input type="date" label="Date" min={localDay()} value={blockDate} onChange={e => setBlockDate(e.target.value)} />
          <Input label="Reason (optional)" placeholder="Holiday, leave" value={blockReason} onChange={e => setBlockReason(e.target.value)} />
          <Button type="submit" className="self-start" disabled={!blockDate || busy}><CalendarOff /> Block date</Button>
        </form>
        {!blocks.length ? <EmptyState title="No blocked dates" className="py-8!" /> : (
          <ul>
            {blocks.map(b => (
              <li key={b.id} className="flex items-center gap-2 border-b border-border-subtle px-5 py-2.5 last:border-b-0">
                <span className="min-w-0 flex-1"><span className="block text-13 font-medium">{formatDate(b.block_date)}</span>{b.reason && <span className="block truncate text-12 text-text-muted">{b.reason}</span>}</span>
                <IconButton size="sm" label={`Unblock ${formatDate(b.block_date)}`} disabled={busy} onClick={() => run(() => api(`/api/schedule-blocks/${b.id}`, { method: 'DELETE' }, token), 'Date unblocked.')}><Trash2 /></IconButton>
              </li>
            ))}
          </ul>
        )}
      </Card>
    </div>
  );
}
