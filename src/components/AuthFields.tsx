import { useState } from 'react';
import { Check, Eye, EyeOff } from 'lucide-react';
import { IconButton, Input, type InputProps } from './ui';

/** Password input with a button that shows or hides what was typed */
export function PasswordInput(props: Omit<InputProps, 'type' | 'size'>) {
  const [visible, setVisible] = useState(false);
  return (
    <Input {...props} size="lg" type={visible ? 'text' : 'password'}
      trailing={
        <IconButton label={visible ? 'Hide password' : 'Show password'} aria-pressed={visible} onClick={() => setVisible(v => !v)}>
          {visible ? <EyeOff /> : <Eye />}
        </IconButton>
      } />
  );
}

/** The 6-digit code from the authenticator app or the email */
export function CodeInput({ value, onChange, ...props }: Omit<InputProps, 'onChange' | 'value' | 'size'> & {
  value: string;
  onChange: (code: string) => void;
}) {
  return (
    <Input {...props} size="lg" value={value} inputMode="numeric" autoComplete="one-time-code" maxLength={6}
      placeholder="000000" inputClassName="text-center text-16 font-medium tracking-[.4em]"
      onChange={e => onChange(e.target.value.replace(/\D/g, '').slice(0, 6))} />
  );
}

// Same rules as passwordError in lib/signInRules
export const PASSWORD_RULES: { label: string; test: (value: string) => boolean }[] = [
  { label: 'At least 12 characters', test: v => v.length >= 12 },
  { label: 'One uppercase letter', test: v => /[A-Z]/.test(v) },
  { label: 'One lowercase letter', test: v => /[a-z]/.test(v) },
  { label: 'One number', test: v => /[0-9]/.test(v) },
  { label: 'One special character', test: v => /[^a-zA-Z0-9]/.test(v) },
];

/** Updates while the password is typed */
export function PasswordChecklist({ value }: { value: string }) {
  return (
    <ul aria-label="Password rules" className="grid grid-cols-1 gap-x-4 gap-y-1.5 sm:grid-cols-2">
      {PASSWORD_RULES.map(rule => {
        const met = rule.test(value);
        return (
          <li key={rule.label} className={`flex items-center gap-1.5 text-12 ${met ? 'text-success-text' : 'text-text-muted'}`}>
            <span aria-hidden className={`flex size-4 shrink-0 items-center justify-center rounded-full border
              ${met ? 'border-transparent bg-accent text-on-accent' : 'border-border'}`}>
              {met && <Check className="size-3" />}
            </span>
            {rule.label}<span className="sr-only">{met ? ' (met)' : ' (not met)'}</span>
          </li>
        );
      })}
    </ul>
  );
}

/** QR code and manual key, used by sign up and by the first sign in */
export function AuthenticatorKey({ qrCode, manualKey }: { qrCode: string; manualKey: string }) {
  return (
    <div className="flex flex-col items-center gap-4 rounded-card border border-border p-4">
      {/* The white edge keeps the code scannable in High Contrast */}
      <img src={qrCode} alt="QR code for the authenticator app" className="size-44 bg-white p-1" />
      <div className="w-full rounded-control bg-muted-bg px-3 py-2">
        <p className="text-12 text-text-muted">Can't scan? Enter this key manually:</p>
        <p className="mt-0.5 break-all font-mono text-13 text-text">{manualKey}</p>
      </div>
    </div>
  );
}
