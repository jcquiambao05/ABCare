import React from 'react';
import { X, CheckCircle2, AlertCircle, AlertTriangle, Info } from 'lucide-react';
import { useToastStore, type Toast } from '../hooks/useToast';

const ICONS = {
  success: CheckCircle2,
  error:   AlertCircle,
  warn:    AlertTriangle,
  info:    Info,
};

const ICON_COLORS = {
  success: 'text-success-dot',
  error:   'text-danger-strong',
  warn:    'text-warning-dot',
  info:    'text-info-dot',
};

function ToastItem({ toast, onRemove }: { toast: Toast; onRemove: (id: string) => void }) {
  const Icon = ICONS[toast.type];
  return (
    <div role={toast.type === 'error' ? 'alert' : 'status'}
      className="flex items-start gap-3 px-4 py-3 rounded-card border border-border bg-surface shadow-pop min-w-[260px] max-w-[340px]"
      style={{ animation: 'toast-in 0.2s ease-out' }}>
      <Icon aria-hidden className={`size-4 shrink-0 mt-0.5 ${ICON_COLORS[toast.type]}`} />
      <p className="flex-1 text-13 font-medium text-text">{toast.message}</p>
      <button type="button" aria-label="Dismiss message" onClick={() => onRemove(toast.id)}
        className="shrink-0 text-text-muted hover:text-text transition-colors cursor-pointer">
        <X className="size-4" />
      </button>
    </div>
  );
}

export default function ToastContainer() {
  const { toasts, remove } = useToastStore();
  if (toasts.length === 0) return null;
  return (
    // In the middle, so a message never covers the Close button of a record or a dialog
    <div className="fixed top-4 left-1/2 -translate-x-1/2 z-[9999] flex flex-col gap-2 pointer-events-none">
      {toasts.map(t => (
        <div key={t.id} className="pointer-events-auto">
          <ToastItem toast={t} onRemove={remove} />
        </div>
      ))}
    </div>
  );
}
