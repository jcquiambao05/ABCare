import { useEffect, useState } from 'react';
import type { QueueEntry } from '../types/index';

/** Patients still in today's queue (waiting or in consultation), or null until it is known */
export function useQueueCount(token: string | null, activeTab: string): number | null {
  const [count, setCount] = useState<number | null>(null);

  useEffect(() => {
    if (!token) { setCount(null); return; }
    let current = true;
    const load = async () => {
      if (document.hidden) return;
      try {
        // Not api(): it signs the user out when a session ends, and a background check must never close an unsaved form
        const res = await fetch('/api/queue', { headers: { Authorization: `Bearer ${token}` } });
        if (!res.ok) return;
        const queue: QueueEntry[] = await res.json();
        if (current) setCount(queue.filter(q => q.status !== 'done').length);
      } catch { /* the badge keeps its last value */ }
    };
    load();
    const interval = setInterval(load, 10_000); // same pace as the queue page
    document.addEventListener('visibilitychange', load);
    return () => {
      current = false;
      clearInterval(interval);
      document.removeEventListener('visibilitychange', load);
    };
  }, [token, activeTab]);

  return count;
}
