import React, { useEffect, useRef, useState } from 'react';
import { AlertCircle, Loader2, Smartphone } from 'lucide-react';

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
    <div className="p-8">
      <div className="text-center mb-6">
        <div className="inline-flex items-center justify-center w-14 h-14 bg-emerald-50 rounded-2xl mb-3">
          <Smartphone className="w-7 h-7 text-emerald-600" />
        </div>
        <h2 className="text-xl font-bold text-slate-900 mb-1">Set Up Authenticator</h2>
        <p className="text-slate-500 text-sm">Every account needs an authenticator app. Scan this QR code with Google Authenticator, Authy or Microsoft Authenticator, then enter the 6-digit code.</p>
      </div>

      {error && (
        <div className="mb-4 p-3 bg-red-50 border border-red-200 rounded-xl flex items-start gap-2">
          <AlertCircle className="w-4 h-4 text-red-500 flex-shrink-0 mt-0.5" />
          <p className="text-sm text-red-600">{error}</p>
        </div>
      )}

      {qrCode && (
        <>
          <div className="flex justify-center mb-4">
            <img src={qrCode} alt="MFA QR Code" className="w-48 h-48" />
          </div>
          <div className="mb-5 p-3 bg-slate-50 rounded-xl border border-slate-200">
            <p className="text-xs text-slate-500 mb-1">Can't scan? Enter this key manually:</p>
            <p className="text-xs font-mono text-emerald-600 break-all">{secret}</p>
          </div>
        </>
      )}

      <form onSubmit={handleSubmit} className="space-y-4">
        <input
          type="text"
          inputMode="numeric"
          aria-label="Verification code"
          value={mfaCode}
          onChange={e => setMfaCode(e.target.value.replace(/\D/g, '').slice(0, 6))}
          required
          className="w-full px-4 py-4 bg-slate-50 border border-slate-200 text-slate-900 text-center text-2xl font-mono tracking-widest rounded-xl focus:ring-2 focus:ring-emerald-500/30 focus:border-emerald-500 outline-none"
          placeholder="000000"
        />
        <button
          type="submit"
          disabled={isLoading || !qrCode || mfaCode.length !== 6}
          className="w-full py-3.5 bg-emerald-500 hover:bg-emerald-600 text-white font-semibold rounded-xl transition-all disabled:opacity-50 flex items-center justify-center gap-2"
        >
          {isLoading ? <><Loader2 className="w-5 h-5 animate-spin" /> Verifying...</> : 'Verify & Continue'}
        </button>
        <button type="button" onClick={onBack} className="w-full text-sm text-slate-500 hover:text-slate-900 transition-colors">
          Back to login
        </button>
      </form>
    </div>
  );
}
