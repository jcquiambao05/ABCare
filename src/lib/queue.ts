import type { StatusTone } from '../components/ui';
import type { QueueEntry } from '../types/index';

export const QUEUE_STATUS: Record<QueueEntry['status'], { label: string; tone: StatusTone }> = {
  waiting: { label: 'Waiting', tone: 'warning' },
  in_consultation: { label: 'In consult', tone: 'info' },
  done: { label: 'Done', tone: 'success' },
};

/** "12 min" or "1 h 5 min" since the patient was added */
export function waitTime(entry: QueueEntry): string {
  const minutes = Math.max(0, Math.floor((Date.now() - new Date(entry.created_at).getTime()) / 60000));
  return minutes < 60 ? `${minutes} min` : `${Math.floor(minutes / 60)} h ${minutes % 60} min`;
}
