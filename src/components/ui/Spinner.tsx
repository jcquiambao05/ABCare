import { Loader2 } from 'lucide-react';

/** Goes next to text that already says what is happening */
export function Spinner({ className = 'size-4' }: { className?: string }) {
  return <Loader2 aria-hidden className={`animate-spin ${className}`} />;
}
