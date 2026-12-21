import { useCallback, useEffect, useState } from 'react';
import { ArrowDown, ArrowRight, ArrowUp, ListOrdered, Phone, ShieldCheck, Sparkles, UserCheck, X } from 'lucide-react';
import { toast } from '../hooks/useToast';
import { api } from '../lib/api';
import { formatDate, formatName, formatPhone, localDay, photoUrl, plural, telLink } from '../lib/format';
import type { QueueEntry } from '../types/index';
import { QUEUE_STATUS, waitTime } from '../lib/queue';
import VisitsChart from './VisitsChart';
import { Avatar, Button, Card, CardHeader, EmptyState, IconButton, Input, LoadError, RowsSkeleton, Skeleton, Spinner, StatusPill, Table, Tabs, Td, Th, Tr, buttonClass } from './ui';

type Range = 'today' | 'week' | 'month' | 'custom';
interface Compared { value: number; previous: number | null; }

interface Stats {
  range: { from: string; to: string };
  previous: { from: string; to: string };
  patientsSeen: Compared;
  appointments: Compared;
  noShowRate: { value: number | null; previous: number | null };
  pendingReviews: number;
  /** Patient with the oldest consultation that waits for a review */
  nextReviewPatientId: string | null;
  dailyVisits: { day: string; count: number }[];
  atRiskPatients: { id: string; full_name: string; contact_number: string | null; no_show_count: number; last_no_show: string }[];
}

const greeting = () => { const h = new Date().getHours(); return h < 12 ? 'Good morning' : h < 18 ? 'Good afternoon' : 'Good evening'; };
const shortDay = (day: string) => formatDate(day).replace(/, \d+$/, '');
const span = ({ from, to }: { from: string; to: string }) => (from === to ? shortDay(from) : `${shortDay(from)} to ${shortDay(to)}`);

function Kpi({ label, value, change, good, note }: {
  label: string;
  value: string | number;
  /** Difference with the period before, already worded */
  change?: { up: boolean; text: string };
  good?: 'up' | 'down';
  note: React.ReactNode;
}) {
  const Arrow = change?.up ? ArrowUp : ArrowDown;
  return (
    <Card className="flex flex-col gap-1 p-5">
      <p className="text-13 text-text-muted">{label}</p>
      <p className="text-28 font-semibold">{value}</p>
      <p className="flex flex-wrap items-center gap-1 text-12 text-text-muted">
        {change && (
          <span className={`inline-flex items-center gap-0.5 font-medium ${(change.up ? 'up' : 'down') === good ? 'text-success-text' : 'text-danger-text'}`}>
            <Arrow aria-hidden className="size-3" /><span className="sr-only">{change.up ? 'Up' : 'Down'} </span>{change.text}
          </span>
        )}
        {note}
      </p>
    </Card>
  );
}

function countChange({ value, previous }: Compared, period: string) {
  if (previous === null || (previous === 0 && value === 0)) return { note: `None on ${period}` };
  if (previous === 0) return { note: `0 on ${period}` };
  const percent = Math.round(((value - previous) / previous) * 100);
  return percent ? { change: { up: percent > 0, text: `${Math.abs(percent)}%` }, note: `vs ${period}` } : { note: `Same as ${period}` };
}

function Briefing({ token }: { token: string }) {
  const [text, setText] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);
  const [hidden, setHidden] = useState(() => localStorage.getItem('briefing_dismissed_date') === localDay());

  useEffect(() => {
    if (hidden) return;
    let cancelled = false;
    (async () => {
      try {
        // Nothing is shown when the local AI is off
        if ((await api('/api/ai/status', {}, token)).online !== true || cancelled) return;
        setLoading(true);
        const data = await api('/api/ai/daily-briefing', {}, token);
        if (!cancelled) setText(data.briefing);
      } catch { /* the briefing is optional */ }
      finally { if (!cancelled) setLoading(false); }
    })();
    return () => { cancelled = true; };
  }, [token, hidden]);

  if (hidden || (!loading && !text)) return null;
  return (
    <Card>
      <CardHeader title={<span className="flex items-center gap-2"><Sparkles aria-hidden className="size-4 text-accent" /> Morning briefing</span>} note="Written by the local AI"
        action={<IconButton size="sm" label="Hide the briefing for today" onClick={() => { localStorage.setItem('briefing_dismissed_date', localDay()); setHidden(true); }}><X /></IconButton>} />
      <div className="px-5 pb-4 text-text-2">
        {loading ? <span role="status" className="flex items-center gap-2 text-13 text-text-muted"><Spinner /> Writing the briefing</span>
          : <p className="whitespace-pre-line">{text}</p>}
      </div>
    </Card>
  );
}

export default function DashboardPage({ token, role, displayName, queue, onQueueChanged, onOpenPage, onOpenPatient }: {
  token: string;
  role: string | null;
  displayName: string | null;
  queue: QueueEntry[] | null;
  onQueueChanged: () => Promise<void>;
  onOpenPage: (tab: string) => void;
  onOpenPatient: (id: string) => void;
}) {
  const [stats, setStats] = useState<Stats | null>(null);
  const [failed, setFailed] = useState(false);
  const [range, setRange] = useState<Range>('month');
  const [custom, setCustom] = useState({ from: '', to: '' });
  const [applied, setApplied] = useState({ from: '', to: '' });
  const [calling, setCalling] = useState(false);

  const load = useCallback(async (isCurrent: () => boolean = () => true) => {
    if (range === 'custom' && !applied.from) return; // keeps the last numbers until dates are applied
    setFailed(false);
    try {
      const data = await api(`/api/dashboard/stats?${range === 'custom' ? `from=${applied.from}&to=${applied.to}` : `range=${range}`}`, {}, token);
      if (isCurrent()) setStats(data);
    } catch { if (isCurrent()) { setFailed(true); setStats(null); } }
  }, [token, range, applied]);

  useEffect(() => {
    let current = true;
    load(() => current);
    return () => { current = false; };
  }, [load]);

  const waiting = queue?.filter(q => q.status === 'waiting') ?? [];
  const open = queue?.filter(q => q.status !== 'done') ?? [];
  const callNext = async () => {
    setCalling(true);
    try {
      await api(`/api/queue/${waiting[0].id}/status`, { method: 'PATCH', body: JSON.stringify({ status: 'in_consultation' }) }, token);
      await onQueueChanged();
    } catch (err) { toast.error((err as Error).message); }
    finally { setCalling(false); }
  };

  const period = stats && span(stats.previous);
  const noShow = stats?.noShowRate;
  const points = noShow && noShow.value !== null && noShow.previous !== null ? noShow.value - noShow.previous : null;
  const single = stats && stats.dailyVisits.length === 1;
  const customInvalid = !custom.from || !custom.to || custom.from > custom.to;

  return (
    <div className="flex-1 overflow-y-auto p-4 md:p-6">
      <div className="flex flex-col gap-4">
        <div className="flex flex-wrap items-end gap-3">
          <div className="mr-auto">
            <h1 className="text-24 font-semibold">{greeting()}{displayName && `, ${displayName}`}</h1>
            <p className="text-13 text-text-muted">
              {[new Date().toLocaleDateString('en-US', { weekday: 'long', month: 'long', day: 'numeric' }),
                queue && `${plural(waiting.length, 'patient')} waiting`,
                stats && `${plural(stats.pendingReviews, 'consult')} to review`].filter(Boolean).join(' · ')}
            </p>
          </div>
          <Tabs label="Period" value={range} onChange={setRange} items={[
            { id: 'today', label: 'Today' }, { id: 'week', label: 'Week' }, { id: 'month', label: 'Month' }, { id: 'custom', label: 'Custom' },
          ]} />
        </div>

        {range === 'custom' && (
          <form className="flex flex-wrap items-end gap-3" onSubmit={e => { e.preventDefault(); if (!customInvalid) setApplied(custom); }}>
            <Input type="date" label="From" max={localDay()} value={custom.from} onChange={e => setCustom(c => ({ ...c, from: e.target.value }))} />
            <Input type="date" label="To" min={custom.from} max={localDay()} value={custom.to} onChange={e => setCustom(c => ({ ...c, to: e.target.value }))} />
            <Button type="submit" variant="primary" disabled={customInvalid}>Apply</Button>
          </form>
        )}

        <Briefing token={token} />

        {failed ? <Card><LoadError what="the dashboard" onRetry={() => load()} /></Card> : <>
          <div className="grid grid-cols-1 gap-4 min-[480px]:grid-cols-2 xl:grid-cols-4">
            {!stats ? Array.from({ length: 4 }, (_, i) => (
              <Card key={i} className="flex flex-col gap-2 p-5"><Skeleton className="h-4 w-24" /><Skeleton className="h-8 w-16" /><Skeleton className="h-3 w-32" /></Card>
            )) : <>
              <Kpi label="Patients seen" value={stats.patientsSeen.value} good="up" {...countChange(stats.patientsSeen, period!)} />
              <Kpi label="Appointments booked" value={stats.appointments.value} good="up" {...countChange(stats.appointments, period!)} />
              <Kpi label="No-show rate" value={noShow!.value === null ? '—' : `${noShow!.value}%`} good="down"
                change={points ? { up: points > 0, text: plural(Math.abs(points), 'point') } : undefined}
                note={noShow!.value === null ? 'No appointments in this period' : points === null ? `No appointments on ${period}` : points ? `vs ${period}` : `Same as ${period}`} />
              <Kpi label="Pending reviews" value={stats.pendingReviews}
                note={stats.nextReviewPatientId
                  ? <button type="button" className="inline-flex min-h-0! cursor-pointer items-center gap-1 rounded-control font-medium text-accent-text hover:underline" onClick={() => onOpenPatient(stats.nextReviewPatientId!)}>Open the oldest <ArrowRight aria-hidden className="size-3" /></button>
                  : 'Nothing to review'} />
            </>}
          </div>

          <div className={`grid grid-cols-1 items-start gap-4 ${single ? '' : 'lg:grid-cols-[minmax(0,1fr)_340px]'}`}>
            {/* One day would be a single bar, which the number above already says */}
            {!single && (
              <Card>
                <CardHeader title={stats && stats.dailyVisits.length > 62 ? 'Weekly visits' : 'Daily visits'} note={stats && span(stats.range)} />
                {!stats ? <div className="px-5 pb-5"><Skeleton className="h-[220px] w-full" /></div>
                  : stats.patientsSeen.value ? <VisitsChart days={stats.dailyVisits} />
                  : <EmptyState title="No visits in this period" className="h-[236px] justify-center py-0!" />}
              </Card>
            )}
            <Card>
              <CardHeader title="Today's queue" action={<Button size="sm" variant="ghost" onClick={() => onOpenPage('queue')}>Open queue</Button>} />
              {!queue ? <RowsSkeleton rows={3} />
                : !open.length ? <EmptyState icon={ListOrdered} title="No one is waiting" className="py-8!" />
                : (
                  <ul className="border-t border-border">
                    {open.slice(0, 4).map(q => (
                      <li key={q.id} className="flex items-center gap-3 border-b border-border-subtle px-5 py-2.5 last:border-b-0">
                        <Avatar size="sm" name={q.patient_name} src={photoUrl(q.profile_photo_path)} />
                        <span className="min-w-0 flex-1">
                          <span title={q.patient_name} className="block truncate text-13 font-medium">{formatName(q.patient_name)}</span>
                          {q.status === 'waiting' && <span className="text-12 text-text-muted">Waiting {waitTime(q)}</span>}
                        </span>
                        <StatusPill tone={QUEUE_STATUS[q.status].tone}>{QUEUE_STATUS[q.status].label}</StatusPill>
                      </li>
                    ))}
                    {open.length > 4 && <li className="px-5 py-2 text-12 text-text-muted">{open.length - 4} more in the queue</li>}
                  </ul>
                )}
              {role === 'admin' && waiting.length > 0 && (
                <div className="border-t border-border px-5 py-3"><Button variant="primary" className="w-full" disabled={calling} onClick={callNext}><UserCheck /> Call next patient</Button></div>
              )}
            </Card>
          </div>

          <Card>
            <CardHeader title="Patients at risk of missing care" note="2 or more no-shows in the last 90 days" />
            {!stats ? <RowsSkeleton rows={2} /> : !stats.atRiskPatients.length ? <EmptyState icon={ShieldCheck} title="No patients at risk" className="py-8!" /> : (
              <div className="rounded-b-card"><Table className="min-w-[620px]">
                <thead><tr><Th className="border-t">Patient</Th><Th className="border-t">No-shows</Th><Th className="border-t">Last missed</Th><Th className="border-t">Phone</Th><Th className="border-t"><span className="sr-only">Action</span></Th></tr></thead>
                <tbody>
                  {stats.atRiskPatients.map(p => {
                    const tel = telLink(p.contact_number);
                    return (
                      <Tr key={p.id}>
                        <Td><button type="button" title={p.full_name} className="min-h-0! cursor-pointer rounded-control text-left font-medium hover:underline" onClick={() => onOpenPatient(p.id)}>{formatName(p.full_name)}</button></Td>
                        <Td className="text-text-2">{p.no_show_count}</Td>
                        <Td className="whitespace-nowrap text-text-2">{formatDate(p.last_no_show)}</Td>
                        <Td className="whitespace-nowrap text-text-2">{formatPhone(p.contact_number)}</Td>
                        <Td className="text-right">{tel && <a href={tel} aria-label={`Call ${p.full_name}`} className={buttonClass('secondary', 'sm')}><Phone /> Call</a>}</Td>
                      </Tr>
                    );
                  })}
                </tbody>
              </Table></div>
            )}
          </Card>
        </>}
      </div>
    </div>
  );
}
