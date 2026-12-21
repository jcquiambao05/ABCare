import type { ReactNode } from 'react';
import { WifiOff, type LucideIcon } from 'lucide-react';
import { Button } from './Button';

export function EmptyState({ icon: Icon, title, message, action, className = '' }: {
  icon?: LucideIcon;
  title: string;
  message?: ReactNode;
  action?: ReactNode;
  className?: string;
}) {
  return (
    <div className={`flex flex-col items-center px-6 py-12 text-center ${className}`}>
      {Icon && (
        <span aria-hidden className="mb-3 flex size-10 items-center justify-center rounded-full bg-muted-bg text-text-muted">
          <Icon className="size-[18px]" />
        </span>
      )}
      <p className="text-14 font-medium text-text">{title}</p>
      {message && <p className="mt-1 max-w-[360px] text-13 text-text-muted">{message}</p>}
      {action && <div className="mt-4">{action}</div>}
    </div>
  );
}

/** A list that could not be loaded */
export function LoadError({ what, onRetry }: { what: string; onRetry: () => void }) {
  return (
    <EmptyState icon={WifiOff} title={`Could not load ${what}`} message="Check the connection to the server, then try again."
      action={<Button onClick={onRetry}>Try again</Button>} />
  );
}
