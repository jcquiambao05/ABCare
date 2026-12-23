import React, { useState } from 'react';
import { ArrowLeft, ShieldCheck } from 'lucide-react';
import { AuthHeading } from './AuthLayout';
import { AuthenticatorKey, CodeInput } from './AuthFields';
import { Button, Notice, Spinner } from './ui';

interface Props {
  setupToken: string;
  onDone: (data: any) => void;
  /** Not given during sign up, where the account already exists */
  onBack?: () => void;
}

/** Shown once, at sign up or at the first sign in. The user chooses to use an authenticator or not. */
export default function MfaSetup({ setupToken, onDone, onBack }: Props) {
  const [choosing, setChoosing] = useState(true);
  const [qrCode, setQrCode] = useState('');
  const [secret, setSecret] = useState('');
  const [mfaCode, setMfaCode] = useState('');
  const [isLoading, setIsLoading] = useState(false);
  const [error, setError] = useState('');

  const post = async (url: string, body: object) => {
    const res = await fetch(url, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(body),
    });
    const data = await res.json();
    if (!res.ok) throw new Error(data.error || 'Authenticator setup failed');
    return data;
  };

  const run = async (action: () => Promise<void>) => {
    setError('');
    setIsLoading(true);
    try { await action(); }
    catch (err) { setError((err as Error).message); }
    finally { setIsLoading(false); }
  };

  const start = () => run(async () => {
    const data = await post('/api/auth/signup-setup-mfa', { setupToken });
    setQrCode(data.qrCode); setSecret(data.secret); setChoosing(false);
  });

  const skip = () => run(async () => onDone(await post('/api/auth/skip-mfa', { setupToken })));

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    run(async () => onDone(await post('/api/auth/signup-verify-mfa', { setupToken, mfaCode })));
  };

  if (choosing) return (
    <>
      {onBack && <Button variant="ghost" size="sm" className="-ml-3 self-start" onClick={onBack}><ArrowLeft />Back to sign in</Button>}
      <AuthHeading title="Protect your account?">
        An authenticator app on your phone shows a 6-digit code. You enter it each time you sign in, so your password alone cannot open patient records.
      </AuthHeading>
      {error && <Notice tone="danger">{error}</Notice>}
      <Button variant="primary" size="lg" disabled={isLoading} onClick={start}><ShieldCheck />Use an authenticator app</Button>
      <Button size="lg" disabled={isLoading} onClick={skip}>Continue without it</Button>
      <p className="text-center text-13 text-text-muted">You can change this later in Settings.</p>
    </>
  );

  return (
    <>
      <Button variant="ghost" size="sm" className="-ml-3 self-start" disabled={isLoading} onClick={() => { setChoosing(true); setError(''); setMfaCode(''); }}><ArrowLeft />Back</Button>
      <AuthHeading title="Set up your authenticator">
        Scan the code with Google Authenticator, Authy or Microsoft Authenticator, then enter the 6-digit code it shows.
      </AuthHeading>
      {error && <Notice tone="danger">{error}</Notice>}
      <AuthenticatorKey qrCode={qrCode} manualKey={secret} />
      <form onSubmit={handleSubmit} className="flex flex-col gap-5">
        <CodeInput label="Verification code" value={mfaCode} onChange={setMfaCode} required />
        <Button type="submit" variant="primary" size="lg" disabled={isLoading || mfaCode.length !== 6}>
          {isLoading ? <><Spinner />Verifying…</> : 'Verify and continue'}
        </Button>
      </form>
    </>
  );
}
