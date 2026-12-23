import { useEffect, useId, useState, type FormEvent, type ReactNode } from 'react';
import { toast } from '../hooks/useToast';
import { useChanged, useUnsaved } from '../hooks/useUnsaved';
import { shownTheme, usePreferences, type Preferences } from '../hooks/usePreferences';
import { passwordError } from '../lib/signInRules';
import { askUnsaved } from '../lib/unsaved';
import { AuthenticatorKey, CodeInput, PasswordChecklist, PasswordInput } from './AuthFields';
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
      <div className={items.length > 3 ? 'grid grid-cols-2 gap-2' : 'flex gap-2'}>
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

// Not api(): it signs the user out when an answer mentions an invalid value, such as a wrong current password
const send = async (path: string, method: string, body?: unknown) => {
  const res = await fetch(path, { method, headers: { 'Content-Type': 'application/json' }, body: body && JSON.stringify(body) });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(data.error || 'The change was not saved.');
  return data;
};

/** Turns the authenticator of this account on or off */
function Authenticator() {
  const [enabled, setEnabled] = useState<boolean | null>(null);
  const [setup, setSetup] = useState<{ qrCode: string; secret: string } | null>(null);
  const [turningOff, setTurningOff] = useState(false);
  const [code, setCode] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const reset = () => { setSetup(null); setTurningOff(false); setCode(''); setPassword(''); setError(''); };

  const load = () => send('/api/auth/me', 'GET').then(d => setEnabled(!!d.user.mfa_enabled)).catch(() => setError('Could not load this setting. Close Settings and try again.'));
  useEffect(() => { load(); }, []);

  const run = async (action: () => Promise<void>) => {
    setBusy(true); setError('');
    try { await action(); }
    catch (err) { setError((err as Error).message); }
    finally { setBusy(false); }
  };
  const turnOn = (e: FormEvent) => {
    e.preventDefault();
    run(async () => { await send('/api/auth/enable-mfa', 'POST', { mfaCode: code }); reset(); setEnabled(true); toast.success('The authenticator is on.'); });
  };
  const turnOff = (e: FormEvent) => {
    e.preventDefault();
    run(async () => { await send('/api/auth/disable-mfa', 'POST', { password }); reset(); setEnabled(false); toast.success('The authenticator is off.'); });
  };

  return (
    <Section title="Authenticator app">
      {error && <Notice tone="danger">{error}</Notice>}
      {enabled !== null && !setup && !turningOff && (
        <>
          <p className="text-13 text-text-muted">{enabled
            ? 'On. You enter a 6-digit code from your phone each time you sign in.'
            : 'Off. You sign in without a code. Turn it on to protect patient records if someone learns your password.'}</p>
          <Button className="self-start" disabled={busy} onClick={() => enabled ? setTurningOff(true) : run(async () => setSetup(await send('/api/auth/setup-mfa', 'GET')))}>
            {enabled ? 'Turn off' : 'Turn on'}
          </Button>
        </>
      )}
      {setup && (
        <form onSubmit={turnOn} className="flex flex-col gap-3">
          <p className="text-13 text-text-muted">Scan the code with Google Authenticator, Authy or Microsoft Authenticator, then enter the 6-digit code it shows.</p>
          <AuthenticatorKey qrCode={setup.qrCode} manualKey={setup.secret} />
          <CodeInput label="Verification code" value={code} onChange={setCode} required />
          <div className="flex gap-2"><Button type="submit" variant="primary" disabled={busy || code.length !== 6}>Turn on</Button><Button disabled={busy} onClick={reset}>Cancel</Button></div>
        </form>
      )}
      {turningOff && (
        <form onSubmit={turnOff} className="flex flex-col gap-3">
          <PasswordInput label="Enter your password to turn it off" autoComplete="current-password" value={password} onChange={e => setPassword(e.target.value)} />
          <div className="flex gap-2"><Button type="submit" variant="primary" disabled={busy || !password}>Turn off</Button><Button disabled={busy} onClick={reset}>Cancel</Button></div>
        </form>
      )}
    </Section>
  );
}

export default function SettingsPanel({ onClose, displayName, onNameChanged }: {
  onClose: () => void;
  displayName: string | null;
  onNameChanged: (name: string) => void;
}) {
  const { preferences, updatePreferences } = usePreferences();
  const set = (patch: Partial<Preferences>) => updatePreferences(patch);
  const [name, setName] = useState(displayName ?? '');
  const [nameError, setNameError] = useState('');
  const [current, setCurrent] = useState('');
  const [next, setNext] = useState('');
  const [repeat, setRepeat] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  useUnsaved('settings', !!(name.trim() && name.trim() !== (displayName ?? '')) || !!(current || next || repeat));
  const close = () => askUnsaved(onClose, 'settings');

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
    <Drawer title="Settings" onClose={close} footer={<p className="text-12 text-text-muted">Appearance and start page are saved at once, for your account only.</p>}>
      <Section title="Appearance">
        <Choice label="Text size" value={preferences.fontSize} onChange={fontSize => set({ fontSize })}
          items={[{ id: 'normal', label: 'Normal' }, { id: 'large', label: 'Large' }, { id: 'xlarge', label: 'Extra large' }]} />
        <Choice label="Theme" value={shownTheme(preferences.theme)} onChange={theme => set({ theme })}
          items={[{ id: 'light', label: 'Light' }, { id: 'dark', label: 'Dark' }]} />
        <div className="flex items-center justify-between gap-3">
          <span className="text-13 font-medium">Compact sidebar<span className="block text-12 font-normal text-text-muted">Shows the icons only</span></span>
          <Toggle label="Compact sidebar" checked={preferences.sidebarCompact} onChange={sidebarCompact => set({ sidebarCompact })} />
        </div>
      </Section>

      <Section title="Start page">
        <Choice label="Page that opens after sign in" value={preferences.defaultTab} onChange={defaultTab => set({ defaultTab })}
          items={[{ id: 'directory', label: 'Patients' }, { id: 'queue', label: 'Queue' }, { id: 'calendar', label: 'Appointments' }, { id: 'dashboard', label: 'Dashboard' }]} />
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

      <Authenticator />
    </Drawer>
  );
}
