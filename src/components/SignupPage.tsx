import React, { useState, useEffect } from 'react';
import { ArrowLeft, Check, CheckCircle2, ClipboardList, Lock, Stethoscope, type LucideIcon } from 'lucide-react';
import AuthLayout, { AuthHeading } from './AuthLayout';
import { AuthenticatorKey, CodeInput, PasswordChecklist, PasswordInput } from './AuthFields';
import { Button, EmptyState, Input, Notice, Skeleton, Spinner } from './ui';
import { passwordError } from '../lib/signInRules';

interface Props {
  onBack: () => void;
  onSignupSuccess: () => void;
}

interface Availability {
  staff_slots: number;
  admin_slots: number;
  registration_open: boolean;
}

// 3 steps: account details → scan QR code → verify code
type Step = 'form' | 'qr' | 'verify' | 'done';

const STEPS: { id: Step; label: string }[] = [
  { id: 'form', label: 'Account' },
  { id: 'qr', label: 'Scan QR' },
  { id: 'verify', label: 'Verify' },
];

function nameError(value: string): string | null {
  const name = value.trim();
  if (name.length < 2) return 'Name must be at least 2 characters';
  if (!/^[a-zA-ZÀ-ÿ\s'\-\.]+$/.test(name)) return 'Name must contain letters only, without numbers or special characters';
  if (name.split(/\s+/).filter(Boolean).length < 2) return 'Enter your first and last name';
  return null;
}

export default function SignupPage({ onBack, onSignupSuccess }: Props) {
  const [availability, setAvailability] = useState<Availability | null>(null);
  const [loadingAvail, setLoadingAvail] = useState(true);
  const [step, setStep] = useState<Step>('form');

  // Step 1 — form fields
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [role, setRole] = useState<'staff' | 'admin'>('staff');
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');

  // Step 2 — MFA QR
  const [setupToken, setSetupToken] = useState('');
  const [qrCode, setQrCode] = useState('');
  const [mfaSecret, setMfaSecret] = useState('');

  // Step 3 — verify code
  const [mfaCode, setMfaCode] = useState('');

  const [isLoading, setIsLoading] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => {
    fetch('/api/auth/signup-availability')
      .then(r => r.json())
      .then(setAvailability)
      .catch(() => setAvailability({ staff_slots: 0, admin_slots: 0, registration_open: false }))
      .finally(() => setLoadingAvail(false));
  }, []);

  // Errors appear after leaving a field, not while it is still empty
  const [touched, setTouched] = useState<Record<string, boolean>>({});
  const leave = (field: string) => () => setTouched(t => ({ ...t, [field]: true }));
  const fieldError = (field: string, value: string, problem: string | null) => (touched[field] && value ? problem : null);

  // ── Step 1: Create account ──────────────────────────────────────────────
  const handleCreateAccount = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');

    const nameProblem = nameError(name);
    if (nameProblem) { setError(nameProblem); return; }

    if (password !== confirmPassword) { setError('Passwords do not match'); return; }
    const problem = passwordError(password);
    if (problem) { setError(problem); return; }

    setIsLoading(true);
    try {
      const res = await fetch('/api/auth/signup', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ name, email, password, confirmPassword, role }),
      });
      const data = await res.json();
      if (!res.ok) { setError(data.error || 'Signup failed'); return; }

      // Account created — now get the QR code for MFA setup
      setSetupToken(data.setupToken);
      const mfaRes = await fetch('/api/auth/signup-setup-mfa', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ setupToken: data.setupToken }),
      });
      const mfaData = await mfaRes.json();
      if (!mfaRes.ok) { setError(mfaData.error || 'MFA setup failed'); return; }

      setQrCode(mfaData.qrCode);
      setMfaSecret(mfaData.secret);
      setStep('qr');
    } catch { setError('Network error. Please try again.'); }
    finally { setIsLoading(false); }
  };

  // ── Step 3: Verify the first TOTP code ─────────────────────────────────
  const handleVerifyMFA = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    setIsLoading(true);
    try {
      const res = await fetch('/api/auth/signup-verify-mfa', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ setupToken, mfaCode }),
      });
      const data = await res.json();
      if (!res.ok) { setError(data.error || 'Invalid code'); return; }
      setStep('done');
    } catch { setError('Network error. Please try again.'); }
    finally { setIsLoading(false); }
  };

  const current = STEPS.findIndex(item => item.id === step);

  return (
    <AuthLayout>
      <div className="fade-in flex flex-col gap-5" key={step}>
        {step === 'form' && (
          <Button variant="ghost" size="sm" className="-ml-3 self-start" onClick={onBack}><ArrowLeft />Back to sign in</Button>
        )}

        {step !== 'done' && (loadingAvail || availability?.registration_open) && (
          <ol aria-label="Sign up steps" className="flex items-center gap-2">
            {STEPS.map((item, i) => (
              <li key={item.id} aria-current={i === current ? 'step' : undefined}
                className={`flex items-center gap-2 text-13 font-medium ${i <= current ? 'text-text' : 'text-text-muted'}
                  ${i > 0 ? 'before:h-px before:w-6 before:bg-border' : ''}`}>
                <span className={`flex size-6 items-center justify-center rounded-full text-12 font-semibold
                  ${i < current ? 'bg-accent text-on-accent' : i === current ? 'bg-accent-soft-2 text-accent-text ring-1 ring-accent' : 'bg-muted-bg text-text-muted'}`}>
                  {i < current ? <Check aria-label="Done" className="size-3.5" /> : i + 1}
                </span>
                {item.label}
              </li>
            ))}
          </ol>
        )}

        {step === 'form' && loadingAvail && (
          <div role="status" className="flex flex-col gap-5">
            <span className="sr-only">Loading</span>
            <Skeleton className="h-9 w-3/4" /><Skeleton className="h-11 w-full" /><Skeleton className="h-11 w-full" /><Skeleton className="h-20 w-full" />
          </div>
        )}

        {step === 'form' && !loadingAvail && !availability?.registration_open && (
          <EmptyState icon={Lock} title="Registration is closed" message="All 4 clinic accounts have been created."
            action={<Button variant="primary" onClick={onBack}>Back to sign in</Button>} />
        )}

        {step === 'form' && !loadingAvail && availability?.registration_open && (
          <>
            <AuthHeading title="Request access">The Super Admin approves every new account.</AuthHeading>
            {error && <Notice tone="danger">{error}</Notice>}
            <form onSubmit={handleCreateAccount} className="flex flex-col gap-5">
              <Input label="Full name" size="lg" autoComplete="name" required
                value={name} onChange={e => setName(e.target.value)} onBlur={leave('name')}
                error={fieldError('name', name, nameError(name))} />
              <Input label="Work email" size="lg" type="email" autoComplete="username" required
                value={email} onChange={e => setEmail(e.target.value)} onBlur={leave('email')}
                error={fieldError('email', email, /^\S+@\S+\.\S+$/.test(email) ? null : 'Enter a complete email address')} />
              <fieldset className="flex flex-col gap-1.5">
                <legend className="mb-1.5 text-13 font-medium">Role</legend>
                <div className="grid grid-cols-2 gap-3">
                  <RoleCard icon={ClipboardList} label="Staff" free={availability.staff_slots} selected={role === 'staff'} onSelect={() => setRole('staff')} />
                  <RoleCard icon={Stethoscope} label="Doctor" free={availability.admin_slots} selected={role === 'admin'} onSelect={() => setRole('admin')} />
                </div>
              </fieldset>
              <PasswordInput label="Password" autoComplete="new-password" required
                value={password} onChange={e => setPassword(e.target.value)} />
              <PasswordChecklist value={password} />
              <PasswordInput label="Confirm password" autoComplete="new-password" required
                value={confirmPassword} onChange={e => setConfirmPassword(e.target.value)} onBlur={leave('confirm')}
                error={fieldError('confirm', confirmPassword, confirmPassword === password ? null : 'Passwords do not match')} />
              <Button type="submit" variant="primary" size="lg" disabled={isLoading}>
                {isLoading ? <><Spinner />Creating account…</> : 'Continue'}
              </Button>
            </form>
          </>
        )}

        {step === 'qr' && (
          <>
            <AuthHeading title="Set up your authenticator">
              Scan the code with Google Authenticator, Authy or Microsoft Authenticator. The app then works without internet.
            </AuthHeading>
            {qrCode && <AuthenticatorKey qrCode={qrCode} manualKey={mfaSecret} />}
            <Button variant="primary" size="lg" onClick={() => setStep('verify')}>I've scanned it</Button>
          </>
        )}

        {step === 'verify' && (
          <>
            <AuthHeading title="Verify your code">Enter the 6-digit code from your authenticator app to confirm it works.</AuthHeading>
            {error && <Notice tone="danger">{error}</Notice>}
            <form onSubmit={handleVerifyMFA} className="flex flex-col gap-5">
              <CodeInput label="Verification code" value={mfaCode} onChange={setMfaCode} required autoFocus />
              <Button type="submit" variant="primary" size="lg" disabled={isLoading || mfaCode.length !== 6}>
                {isLoading ? <><Spinner />Verifying…</> : 'Finish sign up'}
              </Button>
              <Button variant="ghost" size="lg" onClick={() => { setStep('qr'); setError(''); setMfaCode(''); }}>Back to the QR code</Button>
            </form>
          </>
        )}

        {step === 'done' && (
          <EmptyState icon={CheckCircle2} title="Waiting for approval"
            message="Your account was created. You can sign in after the Super Admin approves it."
            action={<Button variant="primary" onClick={onSignupSuccess}>Back to sign in</Button>} />
        )}
      </div>
    </AuthLayout>
  );
}

function RoleCard({ icon: Icon, label, free, selected, onSelect }: {
  icon: LucideIcon;
  label: string;
  free: number;
  selected: boolean;
  onSelect: () => void;
}) {
  const full = free <= 0;
  return (
    <label className={`flex flex-col gap-2 rounded-panel border p-3 transition-colors duration-150 ease-out
      has-focus-visible:outline-2 has-focus-visible:outline-offset-2 has-focus-visible:outline-accent
      ${full ? 'cursor-not-allowed bg-muted-bg text-text-muted' : 'cursor-pointer'}
      ${selected && !full ? 'border-accent bg-accent-soft' : `border-border ${full ? '' : 'hover:bg-bg'}`}`}>
      <input type="radio" name="role" className="sr-only" checked={selected} disabled={full} onChange={onSelect} />
      <Icon aria-hidden className={`size-[18px] ${selected && !full ? 'text-accent' : 'text-text-muted'}`} />
      <span>
        <span className="block text-14 font-medium">{label}</span>
        <span className="block text-12 text-text-muted">{full ? 'No places left' : `${free} of 2 places open`}</span>
      </span>
    </label>
  );
}
