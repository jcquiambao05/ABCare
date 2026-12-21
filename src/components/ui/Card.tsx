import type { HTMLAttributes, ReactNode } from 'react';

export function Card({ className = '', ...props }: HTMLAttributes<HTMLDivElement>) {
  return <div className={`rounded-card border border-border bg-surface ${className}`} {...props} />;
}

export function CardHeader({ title, note, action, className = '' }: {
  title: ReactNode;
  note?: ReactNode;
  action?: ReactNode;
  className?: string;
}) {
  return (
    <div className={`flex flex-wrap items-center gap-2 px-5 py-4 ${className}`}>
      <h2 className="text-15 font-semibold text-text">{title}</h2>
      {note && <span className="text-13 text-text-muted">{note}</span>}
      {action && <div className="ml-auto">{action}</div>}
    </div>
  );
}
