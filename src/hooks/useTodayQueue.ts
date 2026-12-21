import { useCallback, useEffect, useState } from 'react';
import type { QueueEntry } from '../types/index';

/** Today's queue, null until it is known, and a way to read it again at once */
export function useTodayQueue(token: string | null, activeTab: string): { queue: QueueEntry[] | null; refreshQueue: () => Promise<void> } {
  const [queue, setQueue] = useState<QueueEntry[] | null>(null);

  const refreshQueue = useCallback(async () => {
    if (!token) return;
    try {
      // Not api(): it signs the user out when a session ends, and a background check must never close an unsaved form
      const res = await fetch('/api/queue', { headers: { Authorization: `Bearer ${token}` } });
      if (!res.ok) return;
      const next: QueueEntry[] = await res.json();
      // The same list keeps the same reference, so nothing redraws when nothing changed
      setQueue(prev => (JSON.stringify(prev) === JSON.stringify(next) ? prev : next));
    } catch { /* the last known queue stays */ }
  }, [token]);

  useEffect(() => {
    if (!token) { setQueue(null); return; }
    const load = () => { if (!document.hidden) refreshQueue(); };
    load();
    const interval = setInterval(load, 10_000); // same pace as the queue page
    document.addEventListener('visibilitychange', load);
    return () => {
      clearInterval(interval);
      document.removeEventListener('visibilitychange', load);
    };
  }, [token, activeTab, refreshQueue]);

  return { queue, refreshQueue };
}
