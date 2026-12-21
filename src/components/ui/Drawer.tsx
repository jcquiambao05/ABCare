import { type ReactNode } from 'react';
import { createPortal } from 'react-dom';
import { X } from 'lucide-react';
import { IconButton } from './Button';
import { useDialog } from './useDialog';

/** Panel on the right side of the screen, full width on phones. Without a title, the content brings its own header and close button. */
export function Drawer({ title, label, onClose, footer, wide = false, children }: {
  title?: ReactNode;
  /** Names the panel for screen readers when there is no title */
  label?: string;
  onClose: () => void;
  footer?: ReactNode;
  wide?: boolean;
  children: ReactNode;
}) {
  const { panelRef, onKeyDown } = useDialog(onClose);
  return createPortal(
    <div className="fixed inset-0 z-[100] flex justify-end bg-[rgba(15,23,42,.4)]" onKeyDown={onKeyDown}
      onMouseDown={e => { if (e.target === e.currentTarget) onClose(); }}>
      <div ref={panelRef} role="dialog" aria-modal="true" tabIndex={-1} aria-label={typeof title === 'string' ? title : label}
        className={`slide-in flex h-full w-full flex-col border-l border-border bg-surface text-14 text-text shadow-pop outline-none
          ${wide ? 'md:max-w-[640px]' : 'md:max-w-[400px]'}`}>
        {title && (
          <div className="flex shrink-0 items-center gap-3 border-b border-border px-5 py-3">
            <h2 className="min-w-0 flex-1 text-16 font-semibold">{title}</h2>
            <IconButton label="Close" size="sm" onClick={onClose}><X /></IconButton>
          </div>
        )}
        <div className="min-h-0 flex-1 overflow-y-auto">{children}</div>
        {footer && <div className="shrink-0 border-t border-border px-5 py-3">{footer}</div>}
      </div>
    </div>,
    document.body,
  );
}
