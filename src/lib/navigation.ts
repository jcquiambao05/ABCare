import { BarChart2, CalendarDays, HistoryIcon, ListOrdered, MessageSquare, Users, type LucideIcon } from 'lucide-react';

export interface NavItem {
  id: string;
  label: string;
  icon: LucideIcon;
  /** Doctor/Admin and Super Admin only */
  adminOnly?: boolean;
}

export const NAV_GROUPS: { label: string; items: NavItem[] }[] = [
  {
    label: 'Clinical',
    items: [
      { id: 'directory', label: 'Patients', icon: Users },
      { id: 'queue', label: 'Queue', icon: ListOrdered },
      { id: 'calendar', label: 'Appointments', icon: CalendarDays },
    ],
  },
  {
    label: 'Insights',
    items: [
      { id: 'dashboard', label: 'Dashboard', icon: BarChart2 },
      { id: 'audit', label: 'Audit log', icon: HistoryIcon, adminOnly: true },
      { id: 'chat', label: 'Assistant', icon: MessageSquare },
    ],
  },
];
