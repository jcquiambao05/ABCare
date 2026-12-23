import { useEffect, useRef } from 'react';
import { addUnsaved } from '../lib/unsaved';

/** Marks this form as not saved while dirty is true. Close it through askUnsaved. */
export function useUnsaved(name: string, dirty: boolean) {
  useEffect(() => (dirty ? addUnsaved(name) : undefined), [name, dirty]);
}

/** True when the values differ from the first ones. Give null while the form is closed. */
export function useChanged(values: unknown): boolean {
  const first = useRef<string | null>(null);
  const now = values === null ? null : JSON.stringify(values);
  if (now === null || first.current === null) first.current = now;
  return now !== first.current;
}
