import type { ReactNode } from 'react';
import { AlertCircle, AlertTriangle, CheckCircle2, Info } from 'lucide-react';

const TONES = {
  danger:  { box: 'border-danger-border bg-danger-bg text-danger-text', Icon: AlertCircle },
  warning: { box: 'border-border bg-warning-bg text-warning-text', Icon: AlertTriangle },
  success: { box: 'border-accent-soft-2 bg-success-bg text-success-text', Icon: CheckCircle2 },
  info:    { box: 'border-border bg-info-bg text-info-text', Icon: Info },
};

/** Message inside a page or form. Errors are announced to screen readers at once. */
export function Notice({ tone = 'info', action, className = '', children }: {
  tone?: keyof typeof TONES;
  action?: ReactNode;
  className?: string;
  children: ReactNode;
}) {
  const { box, Icon } = TONES[tone];
  return (
    <div role={tone === 'danger' ? 'alert' : 'status'}
      className={`flex items-start gap-2 rounded-panel border px-3 py-2.5 text-13 ${box} ${className}`}>
      <Icon aria-hidden className="mt-px size-4 shrink-0" />
      <div className="min-w-0 flex-1 break-words">{children}</div>
      {action}
    </div>
  );
}
