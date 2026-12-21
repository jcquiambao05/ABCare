import { useId, type ReactNode } from 'react';
import { createPortal } from 'react-dom';
import { X } from 'lucide-react';
import { IconButton } from './Button';
import { useDialog } from './useDialog';

const WIDTHS = { sm: 'max-w-[420px]', md: 'max-w-[560px]', lg: 'max-w-[760px]', xl: 'max-w-[960px]' };

/** Render it only while open. Mark a field with data-autofocus to focus it first. */
export function Modal({ title, description, onClose, footer, size = 'md', role = 'dialog', closeOnBackdrop = false, children }: {
  title: ReactNode;
  description?: ReactNode;
  onClose: () => void;
  footer?: ReactNode;
  size?: keyof typeof WIDTHS;
  role?: 'dialog' | 'alertdialog';
  /** Off by default so a stray click does not lose a half-filled form */
  closeOnBackdrop?: boolean;
  children?: ReactNode;
}) {
  const { panelRef, onKeyDown } = useDialog(onClose);
  const id = useId();

  return createPortal(
    <div className="fixed inset-0 z-[100] flex items-center justify-center bg-[rgba(15,23,42,.4)] p-4"
      onKeyDown={onKeyDown}
      onMouseDown={e => { if (closeOnBackdrop && e.target === e.currentTarget) onClose(); }}>
      <div ref={panelRef} role={role} aria-modal="true" tabIndex={-1}
        aria-labelledby={`${id}-title`} aria-describedby={description ? `${id}-description` : undefined}
        className={`fade-in flex max-h-full w-full flex-col rounded-card border border-border bg-surface text-14 text-text shadow-pop outline-none ${WIDTHS[size]}`}>
        <div className="flex items-start gap-3 px-5 pt-4 pb-3">
          <div className="min-w-0 flex-1">
            <h2 id={`${id}-title`} className="text-16 font-semibold">{title}</h2>
            {description && <p id={`${id}-description`} className="mt-1 text-13 text-text-muted">{description}</p>}
          </div>
          <IconButton label="Close" size="sm" onClick={onClose}><X /></IconButton>
        </div>
        {children && <div className="min-h-0 flex-1 overflow-y-auto px-5 pt-1 pb-5">{children}</div>}
        {footer && <div className="flex flex-wrap justify-end gap-2 border-t border-border px-5 py-3">{footer}</div>}
      </div>
    </div>,
    document.body,
  );
}
