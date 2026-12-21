import type { ReactNode } from 'react';
import { Check, Lock } from 'lucide-react';
import LogoMark from './LogoMark';
import { Avatar, StatusPill, type StatusTone } from './ui';

// Sample names for the picture beside the form. No patient data is loaded before sign in.
const SAMPLE_QUEUE: { name: string; status: string; tone: StatusTone }[] = [
  { name: 'Castillo, Guy R.', status: 'In consult', tone: 'info' },
  { name: 'Dela Cruz, Juan P.', status: 'Waiting · 12 min', tone: 'neutral' },
  { name: 'Castillo, Benjamin N.', status: 'Waiting · 4 min', tone: 'neutral' },
];

const POINTS = [
  'Patient records with history, consults and prescriptions',
  'Live queue and appointment booking with SMS reminders',
  'Role-based access, MFA and a full audit trail',
];

/** Form on the left, product panel on the right. The panel is hidden on small screens. */
export default function AuthLayout({ children }: { children: ReactNode }) {
  return (
    <div className="flex h-screen bg-surface text-text">
      <main className="flex min-w-0 flex-1 flex-col overflow-y-auto px-6 py-8 md:px-12">
        <div className="flex items-center gap-2.5">
          <LogoMark />
          <span className="text-15 font-semibold">ABCare OmniFlow</span>
        </div>
        <div className="flex flex-1 justify-center py-12">
          <div className="my-auto w-full max-w-[380px]">{children}</div>
        </div>
        <footer className="flex items-center gap-4 text-12 text-text-muted">
          <span>© {new Date().getFullYear()} ABCare Clinic</span>
          <span className="ml-auto flex items-center gap-1.5"><Lock aria-hidden className="size-3.5" />MFA protected</span>
        </footer>
      </main>

      <aside aria-label="About ABCare OmniFlow"
        className="hidden min-w-0 flex-1 flex-col justify-center gap-8 overflow-y-auto border-l border-border bg-muted-bg p-12 lg:flex">
        <h2 className="max-w-[520px] text-24 font-semibold tracking-[-.01em]">
          Every patient, visit and queue in one calm workspace.
        </h2>
        <div aria-hidden className="flex max-w-[560px] flex-col gap-2.5 rounded-card border border-border bg-surface p-4 shadow-pop">
          <div className="flex items-center justify-between">
            <span className="text-13 font-semibold">Today’s queue</span>
            <span className="text-12 text-text-muted">Sample</span>
          </div>
          {SAMPLE_QUEUE.map((entry, i) => (
            <div key={entry.name} className="flex items-center gap-2.5 rounded-panel border border-border px-2.5 py-2">
              <Avatar name={entry.name} size="sm" selected={i === 0} />
              <span className="truncate text-13 font-medium">{entry.name}</span>
              <StatusPill tone={entry.tone} className="ml-auto">{entry.status}</StatusPill>
            </div>
          ))}
        </div>
        <ul className="flex max-w-[520px] flex-col gap-3.5">
          {POINTS.map(point => (
            <li key={point} className="flex gap-3 text-14 text-text-2">
              <Check aria-hidden className="mt-0.5 size-[18px] shrink-0 text-accent" />{point}
            </li>
          ))}
        </ul>
      </aside>
    </div>
  );
}

/** Page title of a sign in screen */
export function AuthHeading({ title, children }: { title: string; children?: ReactNode }) {
  return (
    <div>
      <h1 className="text-28 font-semibold tracking-[-.02em]">{title}</h1>
      {children && <p className="mt-2 text-15 text-text-muted">{children}</p>}
    </div>
  );
}
