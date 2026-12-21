import { useRef, type KeyboardEvent, type ReactNode } from 'react';

export interface TabItem<T extends string> {
  id: T;
  label: ReactNode;
  count?: number;
}

const STYLES = {
  segmented: {
    list: 'inline-flex gap-0.5 rounded-panel bg-muted-bg p-[3px]',
    tab: 'h-[30px] rounded-control px-3 text-13',
    active: 'bg-surface text-text shadow-[0_1px_2px_rgba(15,23,42,.08)]',
    idle: 'text-text-3 hover:text-text',
  },
  underline: {
    list: 'flex gap-[18px] border-b border-border',
    tab: 'py-2.5 text-13',
    active: 'text-accent-text shadow-[inset_0_-2px_0_var(--accent)]',
    idle: 'text-text-muted hover:text-text',
  },
};

export function Tabs<T extends string>({ items, value, onChange, label, variant = 'segmented', className = '' }: {
  items: TabItem<NoInfer<T>>[];
  value: T;
  onChange: (id: NoInfer<T>) => void;
  /** Names the group for screen readers */
  label: string;
  variant?: keyof typeof STYLES;
  className?: string;
}) {
  const listRef = useRef<HTMLDivElement>(null);
  const styles = STYLES[variant];

  const handleKeyDown = (e: KeyboardEvent) => {
    const current = items.findIndex(i => i.id === value);
    const next = e.key === 'ArrowRight' ? (current + 1) % items.length
      : e.key === 'ArrowLeft' ? (current - 1 + items.length) % items.length
      : e.key === 'Home' ? 0
      : e.key === 'End' ? items.length - 1
      : -1;
    if (next < 0) return;
    e.preventDefault();
    onChange(items[next].id);
    (listRef.current?.children[next] as HTMLElement | undefined)?.focus();
  };

  return (
    <div className={`max-w-full overflow-x-auto ${className}`}>
      <div ref={listRef} role="tablist" aria-label={label} onKeyDown={handleKeyDown} className={styles.list}>
        {items.map(item => {
          const active = item.id === value;
          return (
            <button key={item.id} type="button" role="tab" aria-selected={active} tabIndex={active ? 0 : -1}
              onClick={() => onChange(item.id)}
              className={`shrink-0 whitespace-nowrap font-medium cursor-pointer transition-colors duration-150 ease-out
                focus-visible:-outline-offset-2 ${styles.tab} ${active ? styles.active : styles.idle}`}>
              {item.label}
              {item.count !== undefined && <span className="ml-1.5 text-text-3">{item.count}</span>}
            </button>
          );
        })}
      </div>
    </div>
  );
}
