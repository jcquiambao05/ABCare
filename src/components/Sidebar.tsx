import type { ReactNode } from 'react';
import { LogOut, Settings, Shield, type LucideIcon } from 'lucide-react';
import { NAV_GROUPS } from '../lib/navigation';
import LogoMark from './LogoMark';
import { Avatar, IconButton } from './ui';

interface Props {
  activeTab: string;
  setActiveTab: (t: string) => void;
  onLogout: () => void;
  role: string | null;
  displayName?: string | null;
  sidebarCompact?: boolean;
  queueCount: number | null;
  /** Accounts waiting for approval, for the Super Admin */
  waitingAccounts?: number;
  onOpenSettings: () => void;
  onOpenAdmin?: () => void;
}

export default function Sidebar({ activeTab, setActiveTab, onLogout, role, displayName, sidebarCompact = false, queueCount, waitingAccounts = 0, onOpenSettings, onOpenAdmin }: Props) {
  // Audit log is for doctor/admin and super admin only
  const canSeeAdminItems = role === 'admin' || role === 'superadmin';
  const groups = NAV_GROUPS.map(g => ({ ...g, items: g.items.filter(i => !i.adminOnly || canSeeAdminItems) }));
  const roleLabel = role === 'superadmin' ? 'Super Admin' : role === 'admin' ? 'Doctor · Admin' : 'Staff';
  const name = displayName || roleLabel;
  const badge = queueCount ? queueCount : null;

  // Labels show from 1280px up, unless Settings has the compact sidebar on
  const wide = sidebarCompact ? 'hidden' : 'hidden xl:block';
  const narrow = sidebarCompact ? 'block' : 'xl:hidden';

  const item = (id: string, label: string, Icon: LucideIcon, onClick: () => void, extra?: ReactNode) => {
    const active = activeTab === id;
    return (
      <button key={id} type="button" title={label} aria-label={label} aria-current={active ? 'page' : undefined} onClick={onClick}
        className={`relative flex w-full items-center gap-2.5 rounded-control px-2.5 py-2 text-14 font-medium cursor-pointer
          transition-colors duration-150 ease-out ${sidebarCompact ? 'justify-center' : 'justify-center xl:justify-start'}
          ${active ? 'bg-accent-soft text-accent-text' : 'text-text-3 hover:bg-muted-bg hover:text-text'}`}>
        <Icon aria-hidden className="size-[18px] shrink-0" />
        <span className={wide}>{label}</span>
        {extra}
      </button>
    );
  };

  const countBadge = (count: number, title: string) => (
    <>
      <span title={title} className={`${wide} ml-auto rounded-full bg-muted-bg px-2 text-12 text-text-2`}>{count}</span>
      <span aria-hidden className={`${narrow} absolute -top-0.5 right-0 min-w-4 rounded-full border border-border bg-surface px-1 text-center text-11 leading-[1.3] text-text-2`}>{count}</span>
    </>
  );
  const queueBadge = badge && countBadge(badge, `${badge} in today's queue`);
  const accountsBadge = waitingAccounts > 0 && countBadge(waitingAccounts, `${waitingAccounts} waiting for approval`);

  return (
    <>
      {/* Desktop and tablet */}
      <aside className={`hidden h-screen shrink-0 flex-col gap-5 overflow-y-auto border-r border-border bg-surface px-3 py-4 md:flex
        ${sidebarCompact ? 'w-16' : 'w-16 xl:w-60'}`}>
        <div className={`flex items-center gap-2.5 py-1 ${sidebarCompact ? 'justify-center' : 'justify-center xl:justify-start xl:px-1.5'}`}>
          <LogoMark />
          <div className={wide}>
            <p className="text-15 font-semibold leading-tight text-text">ABCare</p>
            <p className="text-12 text-text-muted">ABCare Clinic</p>
          </div>
        </div>

        <nav aria-label="Main" className="flex flex-col gap-4">
          {groups.map(group => (
            <div key={group.label} role="group" aria-label={group.label} className="flex flex-col gap-0.5">
              <p aria-hidden className={`${wide} px-2.5 py-1 text-11 font-semibold uppercase tracking-[.06em] text-text-muted`}>{group.label}</p>
              {group.items.map(i => item(i.id, i.label, i.icon, () => setActiveTab(i.id), i.id === 'queue' ? queueBadge : undefined))}
            </div>
          ))}
        </nav>

        <div className="mt-auto flex flex-col gap-0.5">
          {role === 'superadmin' && onOpenAdmin && item('admin-panel', 'Admin panel', Shield, onOpenAdmin, accountsBadge)}
          {item('settings', 'Settings', Settings, onOpenSettings)}
          <div className={`mt-2.5 flex items-center gap-2.5 ${sidebarCompact ? 'flex-col' : 'max-xl:flex-col xl:rounded-card xl:border xl:border-border xl:p-2.5'}`}>
            <span title={`${name}, ${roleLabel}`}><Avatar name={name} /></span>
            <div className={`${wide} min-w-0 flex-1`}>
              <p title={name} className="truncate text-13 font-medium text-text">{name}</p>
              <p className="text-12 text-text-muted">{roleLabel}</p>
            </div>
            <IconButton label="Sign out" size="sm" onClick={onLogout}><LogOut /></IconButton>
          </div>
        </div>
      </aside>

      {/* Phone */}
      <nav aria-label="Main" className="safe-area-pb fixed inset-x-0 bottom-0 z-50 border-t border-border bg-surface md:hidden">
        <div className="flex px-1 pt-1">
          {groups.flatMap(g => g.items).map(i => {
            const active = activeTab === i.id;
            return (
              <button key={i.id} type="button" aria-current={active ? 'page' : undefined} onClick={() => setActiveTab(i.id)}
                className={`relative flex min-w-0 flex-auto flex-col items-center gap-0.5 rounded-control py-1.5 cursor-pointer ${active ? 'text-accent-text' : 'text-text-muted'}`}>
                <i.icon aria-hidden className="size-[18px] shrink-0" />
                <span className="max-w-full truncate text-11 font-medium">{i.label}</span>
                {i.id === 'queue' && badge && (
                  <span className="absolute left-1/2 top-0 ml-1.5 min-w-4 rounded-full border border-border bg-surface px-1 text-center text-11 leading-[1.3] text-text-2">{badge}</span>
                )}
              </button>
            );
          })}
        </div>
        <div className="flex border-t border-border-subtle px-4 *:flex-1">
          {[
            ...(role === 'superadmin' && onOpenAdmin ? [{ label: waitingAccounts ? `Admin panel (${waitingAccounts})` : 'Admin panel', icon: Shield, onClick: onOpenAdmin }] : []),
            { label: 'Settings', icon: Settings, onClick: onOpenSettings },
            { label: 'Sign out', icon: LogOut, onClick: onLogout },
          ].map(a => (
            <button key={a.label} type="button" onClick={a.onClick}
              className="flex items-center justify-center gap-2 text-12 font-medium text-text-muted cursor-pointer hover:text-text">
              <a.icon aria-hidden className="size-4" />
              {a.label}
            </button>
          ))}
        </div>
      </nav>
    </>
  );
}
