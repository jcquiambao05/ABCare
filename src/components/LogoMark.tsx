import { Activity } from 'lucide-react';

export default function LogoMark({ className = '' }: { className?: string }) {
  return (
    <span aria-hidden className={`flex size-8 shrink-0 items-center justify-center rounded-panel bg-accent text-on-accent ${className}`}>
      <Activity className="size-[18px]" />
    </span>
  );
}
