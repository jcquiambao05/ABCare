import type { ReactNode } from 'react';

export function Checkbox({ checked, onChange, children }: { checked: boolean; onChange: (checked: boolean) => void; children: ReactNode }) {
  return (
    <label className="flex cursor-pointer items-center gap-2.5 py-1 text-14 text-text">
      <input type="checkbox" checked={checked} onChange={e => onChange(e.target.checked)} className="size-4 shrink-0 cursor-pointer accent-accent" />
      {children}
    </label>
  );
}
