import type { ReactNode } from 'react';

const TONES = {
  success: { pill: 'bg-success-bg text-success-text', dot: 'bg-success-dot' },
  warning: { pill: 'bg-warning-bg text-warning-text', dot: 'bg-warning-dot' },
  info:    { pill: 'bg-info-bg text-info-text', dot: 'bg-info-dot' },
  danger:  { pill: 'bg-danger-bg text-danger-text', dot: 'bg-danger-strong' },
  neutral: { pill: 'bg-muted-bg text-text-3', dot: 'bg-text-muted' },
};

export type StatusTone = keyof typeof TONES;

export function StatusPill({ tone = 'neutral', className = '', children }: {
  tone?: StatusTone;
  className?: string;
  children: ReactNode;
}) {
  return (
    <span className={`inline-flex items-center gap-1.5 whitespace-nowrap rounded-full px-2 py-0.5 text-12 font-medium ${TONES[tone].pill} ${className}`}>
      <span aria-hidden className={`size-1.5 shrink-0 rounded-full ${TONES[tone].dot}`} />
      {children}
    </span>
  );
}
