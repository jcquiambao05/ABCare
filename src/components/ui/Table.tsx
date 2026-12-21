import type { HTMLAttributes, KeyboardEvent, TableHTMLAttributes, TdHTMLAttributes, ThHTMLAttributes } from 'react';

/** Put it inside a Card. Scrolls sideways when the screen is narrower than the table. */
export function Table({ className = '', ...props }: TableHTMLAttributes<HTMLTableElement>) {
  return (
    <div className="relative overflow-x-auto rounded-[inherit]">
      <table className={`w-full border-separate border-spacing-0 text-left text-14 text-text ${className}`} {...props} />
    </div>
  );
}

export function Th({ className = '', scope = 'col', ...props }: ThHTMLAttributes<HTMLTableCellElement>) {
  return <th scope={scope} className={`border-b border-border bg-bg px-4 py-2.5 text-12 font-medium text-text-muted ${className}`} {...props} />;
}

export function Td({ className = '', ...props }: TdHTMLAttributes<HTMLTableCellElement>) {
  return <td className={`border-b border-border-subtle px-4 py-3 align-middle group-last:border-b-0 ${className}`} {...props} />;
}

/** Body row. With onClick it also opens with Enter or Space. */
export function Tr({ selected = false, onClick, className = '', ...props }: HTMLAttributes<HTMLTableRowElement> & { selected?: boolean }) {
  const interactive = onClick
    ? {
        onClick,
        tabIndex: 0,
        onKeyDown: (e: KeyboardEvent<HTMLTableRowElement>) => {
          if (e.target !== e.currentTarget || (e.key !== 'Enter' && e.key !== ' ')) return;
          e.preventDefault();
          e.currentTarget.click();
        },
      }
    : {};
  return (
    <tr aria-selected={selected || undefined}
      className={`group transition-colors duration-150 ease-out focus-visible:-outline-offset-2
        ${selected ? 'bg-accent-soft [&>:first-child]:shadow-[inset_3px_0_0_var(--accent)]' : onClick ? 'hover:bg-bg' : ''}
        ${onClick ? 'cursor-pointer' : ''} ${className}`}
      {...interactive} {...props} />
  );
}
