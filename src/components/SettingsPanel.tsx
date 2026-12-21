import { useId, useState, type FormEvent, type ReactNode } from 'react';
import { toast } from '../hooks/useToast';
import { usePreferences, type Preferences } from '../hooks/usePreferences';
import { passwordError } from '../lib/signInRules';
import { PasswordChecklist, PasswordInput } from './AuthFields';
import { Button, Drawer, Input, Notice, Toggle } from './ui';

function Section({ title, children }: { title: string; children: ReactNode }) {
  return (
    <section className="flex flex-col gap-3 border-b border-border px-5 py-5 last:border-b-0">
      <h3 className="text-14 font-semibold">{title}</h3>
      {children}
    </section>
  );
}

/** A few choices side by side, one of them selected */
function Choice<T extends string>({ label, value, onChange, items }: {
  label: string;
  value: T;
  onChange: (value: NoInfer<T>) => void;
  items: { id: NoInfer<T>; label: string }[];
}) {
  const id = useId();
  return (
    <fieldset>
      <legend className="mb-1.5 text-13 font-medium">{label}</legend>
      <div className="flex gap-2">
        {items.map(i => (
          <label key={i.id} className={`flex h-9 flex-1 cursor-pointer items-center justify-center whitespace-nowrap rounded-control border px-2 text-13 font-medium transition-colors duration-150 ease-out
            has-focus-visible:outline-2 has-focus-visible:outline-offset-2 has-focus-visible:outline-accent
            ${i.id === value ? 'border-accent bg-accent-soft text-accent-text' : 'border-border text-text-3 hover:bg-bg'}`}>
            <input type="radio" name={id} className="sr-only" checked={i.id === value} onChange={() => onChange(i.id)} />
            {i.label}
          </label>
        ))}
      </div>
    </fieldset>
  );
}

export default function SettingsPanel({ token, onClose, displayName, onNameChanged }: {
  token: string;
  onClose: () => void;
  displayName: string | null;
  onNameChanged: (name: string) => void;
}) {
  const { preferences, updatePreferences } = usePreferences();
  const set = (patch: Partial<Preferences>) => updatePreferences(patch, token);
  const [name, setName] = useState(displayName ?? '');
  const [nameError, setNameError] = useState('');
  const [current, setCurrent] = useState('');
  const [next, setNext] = useState('');
  const [repeat, setRepeat] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  // Not api(): it signs the user out when an answer mentions an invalid value, such as a wrong current password
  const send = async (path: string, method: string, body: unknown) => {
    const res = await fetch(path, { method, headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' }, body: JSON.stringify(body) });
    if (!res.ok) throw new Error((await res.json().catch(() => ({}))).error || 'The change was not saved.');
  };

  const saveName = async (e: FormEvent) => {
    e.preventDefault();
    setBusy(true); setNameError('');
    try {
      await send('/api/auth/display-name', 'PATCH', { display_name: name.trim() });
      onNameChanged(name.trim());
      toast.success('Your name was updated.');
    } catch (err) { setNameError((err as Error).message); }
    finally { setBusy(false); }
  };

  const changePassword = async (e: FormEvent) => {
    e.preventDefault();
    const problem = passwordError(next) ?? (next !== repeat ? 'The new passwords do not match' : null);
    if (problem) { setError(problem); return; }
    setBusy(true); setError('');
    try {
      await send('/api/auth/change-password', 'POST', { currentPassword: current, newPassword: next });
      setCurrent(''); setNext(''); setRepeat('');
      toast.success('Your password was changed.');
    } catch (err) { setError((err as Error).message); }
    finally { setBusy(false); }
  };

  return (
    <Drawer title="Settings" onClose={onClose} footer={<p className="text-12 text-text-muted">Appearance and start page are saved at once, for your account only.</p>}>
      <Section title="Appearance">
        <Choice label="Text size" value={preferences.fontSize} onChange={fontSize => set({ fontSize })}
          items={[{ id: 'normal', label: 'Normal' }, { id: 'large', label: 'Large' }, { id: 'xlarge', label: 'Extra large' }]} />
        <Choice label="Theme" value={preferences.theme === 'high-contrast' ? 'high-contrast' : 'light'} onChange={theme => set({ theme })}
          items={[{ id: 'light', label: 'Light' }, { id: 'high-contrast', label: 'High contrast' }]} />
        <div className="flex items-center justify-between gap-3">
          <span className="text-13 font-medium">Compact sidebar<span className="block text-12 font-normal text-text-muted">Shows the icons only</span></span>
          <Toggle label="Compact sidebar" checked={preferences.sidebarCompact} onChange={sidebarCompact => set({ sidebarCompact })} />
        </div>
      </Section>

      <Section title="Start page">
        <Choice label="Page that opens after sign in" value={preferences.defaultTab} onChange={defaultTab => set({ defaultTab })}
          items={[{ id: 'directory', label: 'Patients' }, { id: 'queue', label: 'Queue' }, { id: 'dashboard', label: 'Dashboard' }]} />
      </Section>

      <Section title="Your name">
        <form onSubmit={saveName} className="flex flex-col gap-3">
          <Input label="Display name" autoComplete="name" value={name} error={nameError} onChange={e => setName(e.target.value)} />
          <Button type="submit" className="self-start" disabled={busy || !name.trim() || name.trim() === displayName}>Save name</Button>
        </form>
      </Section>

      <Section title="Password">
        <form onSubmit={changePassword} className="flex flex-col gap-3">
          {error && <Notice tone="danger">{error}</Notice>}
          <PasswordInput label="Current password" autoComplete="current-password" value={current} onChange={e => setCurrent(e.target.value)} />
          <PasswordInput label="New password" autoComplete="new-password" value={next} onChange={e => setNext(e.target.value)} />
          {next && <PasswordChecklist value={next} />}
          <PasswordInput label="Confirm new password" autoComplete="new-password" value={repeat} onChange={e => setRepeat(e.target.value)} />
          <Button type="submit" className="self-start" disabled={busy || !current || !next || !repeat}>Change password</Button>
        </form>
      </Section>
    </Drawer>
  );
}
