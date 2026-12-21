import { useId, useState } from 'react';
import { CalendarDays, ChevronLeft, ChevronRight } from 'lucide-react';
import { formatDate, localDay } from '../../lib/format';
import { IconButton } from './Button';
import { FIELD, Label } from './Input';

const WEEKDAYS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];

/** Calendar field that can turn single days off, which the browser's own date field cannot do. Opens inside the form. */
export function DatePicker({ label, value, onChange, disabledReason, error }: {
  label: string;
  /** "2026-12-21" */
  value: string;
  onChange: (day: string) => void;
  /** Why a day cannot be picked, or null when it can */
  disabledReason: (day: string) => string | null;
  error?: string;
}) {
  const id = useId();
  const [open, setOpen] = useState(false);
  const [view, setView] = useState(() => {
    const [y, m] = (value || localDay()).split('-').map(Number);
    return new Date(y, m - 1, 1);
  });
  const today = localDay();
  const year = view.getFullYear();
  const month = view.getMonth();
  const days = new Date(year, month + 1, 0).getDate();

  return (
    <div className="flex flex-col gap-1.5">
      <Label htmlFor={id}>{label}</Label>
      <button id={id} type="button" aria-expanded={open} onClick={() => setOpen(o => !o)}
        aria-describedby={error ? `${id}-note` : undefined}
        className={`${FIELD} flex h-9 cursor-pointer items-center justify-between ${error ? 'border-danger-strong' : 'border-border'}`}>
        <span>{value ? formatDate(value) : 'Select a date'}</span>
        <CalendarDays aria-hidden className="size-4 text-text-muted" />
      </button>
      {open && (
        <div className="fade-in rounded-panel border border-border p-3">
          <div className="mb-2 flex items-center">
            <IconButton label="Previous month" size="sm" onClick={() => setView(new Date(year, month - 1, 1))}><ChevronLeft /></IconButton>
            <span aria-live="polite" className="flex-1 text-center text-13 font-semibold">
              {view.toLocaleDateString('en-US', { month: 'long', year: 'numeric' })}
            </span>
            <IconButton label="Next month" size="sm" onClick={() => setView(new Date(year, month + 1, 1))}><ChevronRight /></IconButton>
          </div>
          <div className="grid grid-cols-7 gap-0.5 text-center text-12">
            {WEEKDAYS.map(d => <span key={d} aria-hidden className="py-1 text-text-muted">{d}</span>)}
            {Array.from({ length: days }, (_, i) => {
              const day = localDay(new Date(year, month, i + 1));
              const reason = disabledReason(day);
              const selected = day === value;
              return (
                <button key={day} type="button" disabled={!!reason} title={reason ?? undefined}
                  aria-label={`${formatDate(day)}${reason ? `, ${reason}` : ''}`} aria-pressed={selected}
                  style={i === 0 ? { gridColumnStart: view.getDay() + 1 } : undefined}
                  onClick={() => { onChange(day); setOpen(false); }}
                  className={`h-8 min-h-0! rounded-control text-13 transition-colors duration-150 ease-out
                    ${selected ? 'bg-accent font-semibold text-on-accent'
                      : reason ? 'cursor-not-allowed text-text-muted line-through opacity-60'
                      : `cursor-pointer hover:bg-muted-bg ${day === today ? 'font-semibold text-accent-text ring-1 ring-inset ring-accent' : ''}`}`}>
                  {i + 1}
                </button>
              );
            })}
          </div>
        </div>
      )}
      {error && <p id={`${id}-note`} role="alert" className="text-12 text-danger-text">{error}</p>}
    </div>
  );
}
