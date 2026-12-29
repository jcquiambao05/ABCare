import { useEffect, useRef, useState, type KeyboardEvent } from 'react';
import { createPortal } from 'react-dom';
import { MoreHorizontal, type LucideIcon } from 'lucide-react';
import { IconButton, type ButtonProps } from './Button';

export interface MenuItem {
  label: string;
  icon?: LucideIcon;
  onSelect: () => void;
  danger?: boolean;
  disabled?: boolean;
}

const MENU_WIDTH = 200;
const GAP = 4;

/** Secondary actions behind a "more" button. Drawn on the page body so tables do not cut it off. */
export function KebabMenu({ items, label = 'More actions', size = 'md', variant = 'ghost', className = '' }: {
  items: MenuItem[];
  label?: string;
  size?: ButtonProps['size'];
  variant?: ButtonProps['variant'];
  className?: string;
}) {
  const [position, setPosition] = useState<{ left: number; top?: number; bottom?: number } | null>(null);
  const buttonRef = useRef<HTMLButtonElement>(null);
  const menuRef = useRef<HTMLDivElement>(null);
  const open = position !== null;

  const close = (returnFocus = true) => {
    setPosition(null);
    if (returnFocus) buttonRef.current?.focus();
  };

  const toggle = () => {
    if (open) { close(); return; }
    const box = buttonRef.current!.getBoundingClientRect();
    const left = Math.max(8, Math.min(box.right - MENU_WIDTH, window.innerWidth - MENU_WIDTH - 8));
    const openUp = box.bottom > window.innerHeight / 2;
    setPosition(openUp ? { left, bottom: window.innerHeight - box.top + GAP } : { left, top: box.bottom + GAP });
  };

  useEffect(() => {
    if (!open) return;
    (menuRef.current?.querySelector<HTMLElement>('[role="menuitem"]:not([disabled])') ?? menuRef.current)?.focus();
    const onPointerDown = (e: PointerEvent) => {
      const target = e.target as Node;
      if (!menuRef.current?.contains(target) && !buttonRef.current?.contains(target)) setPosition(null);
    };
    const onMove = () => setPosition(null);
    document.addEventListener('pointerdown', onPointerDown);
    window.addEventListener('scroll', onMove, true);
    window.addEventListener('resize', onMove);
    return () => {
      document.removeEventListener('pointerdown', onPointerDown);
      window.removeEventListener('scroll', onMove, true);
      window.removeEventListener('resize', onMove);
    };
  }, [open]);

  const handleKeyDown = (e: KeyboardEvent) => {
    e.stopPropagation();
    if (e.key === 'Escape') { e.preventDefault(); close(); return; }
    if (e.key === 'Tab') { close(); return; }
    if (!['ArrowDown', 'ArrowUp', 'Home', 'End'].includes(e.key)) return;
    e.preventDefault();
    const nodes = [...menuRef.current!.querySelectorAll<HTMLElement>('[role="menuitem"]:not([disabled])')];
    const current = nodes.indexOf(document.activeElement as HTMLElement);
    const next = e.key === 'Home' ? 0
      : e.key === 'End' ? nodes.length - 1
      : (current + (e.key === 'ArrowDown' ? 1 : -1) + nodes.length) % nodes.length;
    nodes[next]?.focus();
  };

  return (
    // A click here must not also open the table row behind it
    <span className={`inline-flex ${className}`} onClick={e => e.stopPropagation()}>
      <IconButton ref={buttonRef} label={label} size={size} variant={variant}
        aria-haspopup="menu" aria-expanded={open} onClick={toggle}>
        <MoreHorizontal />
      </IconButton>
      {open && createPortal(
        <div ref={menuRef} role="menu" aria-label={label} tabIndex={-1} onKeyDown={handleKeyDown}
          style={{ ...position, width: MENU_WIDTH }}
          className="fixed z-[110] rounded-panel border border-border bg-surface p-1 shadow-pop outline-none">
          {items.map(item => (
            <button key={item.label} type="button" role="menuitem" tabIndex={-1} disabled={item.disabled}
              onClick={() => { close(); item.onSelect(); }}
              className={`flex w-full items-center gap-2 rounded-control px-2.5 py-2 text-left text-13 font-medium cursor-pointer
                transition-colors duration-150 ease-out focus-visible:-outline-offset-2 disabled:cursor-not-allowed disabled:opacity-50
                ${item.danger ? 'text-danger-text hover:bg-danger-bg' : 'text-text-2 hover:bg-muted-bg'}`}>
              {item.icon && <item.icon aria-hidden className="size-4 shrink-0" />}
              {item.label}
            </button>
          ))}
        </div>,
        document.body,
      )}
    </span>
  );
}
