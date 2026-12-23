/** Forms on the screen with typed text that is not saved. The name tells which form it is. */
const forms = new Map<symbol, string>();
let ask: (action: () => void) => void = action => action();

export function addUnsaved(name: string) {
  const key = Symbol(name);
  forms.set(key, name);
  return () => { forms.delete(key); };
}

export const hasUnsaved = (name?: string) => (name ? [...forms.values()].includes(name) : forms.size > 0);

/** Also called before the page reloads by itself, so the question of the browser never blocks a sign out. */
export function clearUnsaved(name?: string) {
  for (const [key, formName] of forms) if (!name || name === formName) forms.delete(key);
}

/** Runs the action at once, or after the user agrees to lose typed text. Without a name, it asks about every form. */
export function askUnsaved(action: () => void, name?: string) {
  if (!hasUnsaved(name)) { action(); return; }
  ask(() => { clearUnsaved(name); action(); });
}

export const onAskUnsaved = (show: typeof ask) => { ask = show; };
