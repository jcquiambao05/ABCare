import { useEffect, useState } from 'react';
import { hasUnsaved, onAskUnsaved } from '../lib/unsaved';
import { ConfirmDialog } from './ui';

/** The question before typed text is lost. Render it once. */
export default function UnsavedDialog() {
  const [action, setAction] = useState<(() => void) | null>(null);

  useEffect(() => {
    onAskUnsaved(next => setAction(() => next));
    // Closing or reloading the browser tab. The browser shows its own text.
    const onLeave = (e: BeforeUnloadEvent) => { if (hasUnsaved()) e.preventDefault(); };
    window.addEventListener('beforeunload', onLeave);
    return () => { onAskUnsaved(run => run()); window.removeEventListener('beforeunload', onLeave); };
  }, []);

  if (!action) return null;
  return (
    <ConfirmDialog danger title="Discard what you typed?" message="It is not saved yet." confirmLabel="Discard" cancelLabel="Keep editing"
      onCancel={() => setAction(null)} onConfirm={() => { setAction(null); action(); }} />
  );
}
