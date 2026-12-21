import { useState, type KeyboardEvent } from 'react';
import { formatDate, localDay, plural } from '../lib/format';
import { isSunday } from '../lib/schedule';

const HEIGHT = 200;
const shortDay = (day: string) => formatDate(day).replace(/, \d+$/, '');

/** Round axis steps, at most four of them */
function axisTicks(max: number): number[] {
  let step = 1;
  for (let base = 1; max / step > 4; base *= 10) step = [1, 2, 5, 10].map(n => n * base).find(n => max / n <= 4) ?? step;
  return Array.from({ length: Math.max(1, Math.ceil(max / step)) + 1 }, (_, i) => i * step);
}

/** Patients seen per day, or per week when the period is longer than two months */
export default function VisitsChart({ days }: { days: { day: string; count: number }[] }) {
  const [active, setActive] = useState<number | null>(null);
  const weekly = days.length > 62;
  const bars = weekly
    ? Array.from({ length: Math.ceil(days.length / 7) }, (_, i) => days.slice(i * 7, i * 7 + 7))
        .map(week => ({ day: week[0].day, label: `${shortDay(week[0].day)} to ${formatDate(week[week.length - 1].day)}`, count: week.reduce((n, d) => n + d.count, 0) }))
    : days.map(d => ({ ...d, label: `${new Date(`${d.day}T12:00:00`).toLocaleDateString('en-US', { weekday: 'short' })}, ${formatDate(d.day)}` }));

  // The clinic is closed on Sundays, so they would pull a daily average down
  const counted = weekly ? bars : bars.filter(b => b.count > 0 || !isSunday(b.day));
  const average = counted.length ? bars.reduce((n, b) => n + b.count, 0) / counted.length : 0;
  const averageText = average.toFixed(1).replace(/\.0$/, '');
  const ticks = axisTicks(Math.max(...bars.map(b => b.count)));
  const top = ticks[ticks.length - 1];
  const labelEvery = Math.ceil(bars.length / 7);
  const today = localDay();
  const shown = active !== null ? bars[active] : null;

  const onKeyDown = (e: KeyboardEvent) => {
    if (e.key !== 'ArrowLeft' && e.key !== 'ArrowRight') return;
    e.preventDefault();
    setActive(i => (i === null ? (e.key === 'ArrowRight' ? 0 : bars.length - 1) : Math.min(bars.length - 1, Math.max(0, i + (e.key === 'ArrowRight' ? 1 : -1)))));
  };

  return (
    <div className="px-5 pb-4">
      <div className="flex gap-2">
        <div aria-hidden className="relative w-7 shrink-0 text-right text-11 text-text-muted" style={{ height: HEIGHT }}>
          {ticks.map(t => <span key={t} className="absolute right-0 translate-y-1/2 leading-none" style={{ bottom: `${(t / top) * 100}%` }}>{t}</span>)}
        </div>
        <div role="group" tabIndex={0} onKeyDown={onKeyDown} onBlur={() => setActive(null)} onMouseLeave={() => setActive(null)}
          aria-label={`Patients seen per ${weekly ? 'week' : 'day'}, average ${averageText}. Use the left and right arrow keys to read each bar.`}
          className="relative min-w-0 flex-1" style={{ height: HEIGHT }}>
          {ticks.map(t => <span key={t} aria-hidden className={`absolute inset-x-0 border-t ${t ? 'border-border-subtle' : 'border-border'}`} style={{ bottom: `${(t / top) * 100}%` }} />)}
          <div aria-hidden className="absolute inset-0 flex">
            {bars.map((b, i) => (
              <span key={b.day} onMouseEnter={() => setActive(i)} className="flex h-full min-w-0 flex-1 items-end justify-center px-px">
                <span className={`w-full max-w-6 rounded-t-[4px] transition-colors duration-150 ease-out ${i === active || b.day === today ? 'bg-accent' : 'bg-(--chart-bar)'}`}
                  style={{ height: `${(b.count / top) * 100}%` }} />
              </span>
            ))}
          </div>
          {average > 0 && (
            <span aria-hidden className="pointer-events-none absolute inset-x-0 border-t-[1.5px] border-dashed border-text-muted" style={{ bottom: `${(average / top) * 100}%` }}>
              <span className="absolute bottom-0.5 right-0 rounded-[4px] bg-surface px-1 text-11 text-text-3">Average {averageText}</span>
            </span>
          )}
          {shown && active !== null && (
            <div role="status" className="pointer-events-none absolute z-10 -translate-x-1/2 whitespace-nowrap rounded-panel border border-border bg-surface px-3 py-2 text-12 shadow-pop"
              style={{ left: `clamp(80px, ${((active + 0.5) / bars.length) * 100}%, calc(100% - 80px))`, bottom: `min(${(shown.count / top) * 100}% + 8px, ${HEIGHT - 48}px)` }}>
              <span className="block font-semibold text-text">{plural(shown.count, 'patient')}</span>
              <span className="text-text-muted">{shown.label}</span>
            </div>
          )}
        </div>
      </div>
      <div aria-hidden className="ml-9 mt-2 flex text-11 text-text-muted">
        {bars.map((b, i) => <span key={b.day} className="relative h-4 min-w-0 flex-1">{i % labelEvery === 0 && <span className="absolute left-1/2 -translate-x-1/2 whitespace-nowrap">{bars.length <= 7 && !weekly ? b.label.slice(0, 3) : shortDay(b.day)}</span>}</span>)}
      </div>
      <table className="sr-only">
        <caption>Patients seen</caption>
        <thead><tr><th scope="col">{weekly ? 'Week' : 'Day'}</th><th scope="col">Patients</th></tr></thead>
        <tbody>{bars.map(b => <tr key={b.day}><th scope="row">{b.label}</th><td>{b.count}</td></tr>)}</tbody>
      </table>
    </div>
  );
}
