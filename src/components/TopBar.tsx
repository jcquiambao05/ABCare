import { Search } from 'lucide-react';
import { NAV_GROUPS } from '../lib/navigation';

export default function TopBar({ activeTab, onSearch }: { activeTab: string; onSearch: () => void }) {
  const group = NAV_GROUPS.find(g => g.items.some(i => i.id === activeTab));
  const page = group?.items.find(i => i.id === activeTab);

  return (
    <header className="flex h-14 shrink-0 items-center gap-4 border-b border-border bg-surface px-4 md:px-6">
      <nav aria-label="Breadcrumb" className="min-w-0 truncate text-14 text-text-muted">
        <span className="max-sm:hidden">{group?.label} <span aria-hidden>/</span> </span>
        <span aria-current="page" className="font-medium text-text">{page?.label}</span>
      </nav>
      <button type="button" onClick={onSearch} aria-label="Search patients" aria-keyshortcuts="Control+K"
        className="ml-auto flex h-9 w-80 max-w-[60%] items-center gap-2 rounded-control border border-border bg-bg px-2.5 text-13 text-text-muted
          cursor-pointer transition-colors duration-150 ease-out hover:bg-muted-bg">
        <Search aria-hidden className="size-4 shrink-0" />
        <span className="truncate">Search patients…</span>
        <kbd className="ml-auto shrink-0 rounded-[4px] border border-border bg-surface px-1.5 font-sans text-11 max-md:hidden">Ctrl K</kbd>
      </button>
    </header>
  );
}
