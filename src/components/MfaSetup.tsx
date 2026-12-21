import React, { useEffect, useRef, useState } from 'react';
import { ArrowLeft } from 'lucide-react';
import { AuthHeading } from './AuthLayout';
import { AuthenticatorKey, CodeInput } from './AuthFields';
import { Button, Notice, Skeleton, Spinner } from './ui';

interface Props {
  setupToken: string;
  onDone: (data: any) => void;
  onBack: () => void;
}

/** Shown at sign in when the account has no authenticator yet. */
export default function MfaSetup({ setupToken, onDone, onBack }: Props) {
  const [qrCode, setQrCode] = useState('');
  const [secret, setSecret] = useState('');
  const [mfaCode, setMfaCode] = useState('');
  const [isLoading, setIsLoading] = useState(false);
  const [error, setError] = useState('');
  const requested = useRef(false);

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

  useEffect(() => {
    // Each request replaces the secret, so ask only once
    if (requested.current) return;
    requested.current = true;
    post('/api/auth/signup-setup-mfa', { setupToken })
      .then(data => { setQrCode(data.qrCode); setSecret(data.secret); })
      .catch(err => setError(err.message));
  }, [setupToken]);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    setIsLoading(true);
    try {
      onDone(await post('/api/auth/signup-verify-mfa', { setupToken, mfaCode }));
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setIsLoading(false);
    }
  };

  return (
    <>
      <Button variant="ghost" size="sm" className="-ml-3 self-start" onClick={onBack}><ArrowLeft />Back to sign in</Button>
      <AuthHeading title="Set up your authenticator">
        Scan the code with Google Authenticator, Authy or Microsoft Authenticator, then enter the 6-digit code it shows.
      </AuthHeading>
      {error && <Notice tone="danger">{error}</Notice>}
      {qrCode ? <AuthenticatorKey qrCode={qrCode} manualKey={secret} /> : !error && <Skeleton className="h-64 w-full" />}
      <form onSubmit={handleSubmit} className="flex flex-col gap-5">
        <CodeInput label="Verification code" value={mfaCode} onChange={setMfaCode} required />
        <Button type="submit" variant="primary" size="lg" disabled={isLoading || !qrCode || mfaCode.length !== 6}>
          {isLoading ? <><Spinner />Verifying…</> : 'Verify and continue'}
        </Button>
      </form>
    </>
  );
}
