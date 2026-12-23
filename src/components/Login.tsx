/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { useState, useEffect } from 'react';
import { ArrowLeft } from 'lucide-react';
import { checkSessionExpiry } from '../lib/api';
import { passwordError } from '../lib/signInRules';
import AuthLayout, { AuthHeading } from './AuthLayout';
import { CodeInput, PasswordChecklist, PasswordInput } from './AuthFields';
import MfaSetup from './MfaSetup';
import { Button, Input, Notice, Spinner } from './ui';

interface LoginProps {
  onLoginSuccess: (data: any) => void;
  onShowSignup: () => void;
}

const LINK = 'cursor-pointer rounded-control text-13 font-medium text-accent hover:text-accent-hover disabled:cursor-not-allowed disabled:text-text-muted';

/** Shown only while the clinic still has free account slots */
function SignupLink({ onClick }: { onClick: () => void }) {
  const [open, setOpen] = useState(false);
  useEffect(() => {
    fetch('/api/auth/signup-availability')
      .then(r => r.json())
      .then(d => setOpen(d.registration_open))
      .catch(() => setOpen(false));
  }, []);
  if (!open) return null;
  return (
    <p className="text-center text-13 text-text-muted">
      New team member?{' '}
      <button type="button" onClick={onClick} className={LINK}>Request access</button>
    </p>
  );
}

// The Google logo keeps its own colors, as Google requires
const GoogleLogo = () => (
  <svg aria-hidden className="size-[18px]!" viewBox="0 0 24 24">
    <path fill="#4285F4" d="M22.56 12.25c0-.78-.07-1.53-.2-2.25H12v4.26h5.92c-.26 1.37-1.04 2.53-2.21 3.31v2.77h3.57c2.08-1.92 3.28-4.74 3.28-8.09z"/>
    <path fill="#34A853" d="M12 23c2.97 0 5.46-.98 7.28-2.66l-3.57-2.77c-.98.66-2.23 1.06-3.71 1.06-2.86 0-5.29-1.93-6.16-4.53H2.18v2.84C3.99 20.53 7.7 23 12 23z"/>
    <path fill="#FBBC05" d="M5.84 14.09c-.22-.66-.35-1.36-.35-2.09s.13-1.43.35-2.09V7.07H2.18C1.43 8.55 1 10.22 1 12s.43 3.45 1.18 4.93l2.85-2.22.81-.62z"/>
    <path fill="#EA4335" d="M12 5.38c1.62 0 3.06.56 4.21 1.64l3.15-3.15C17.45 2.09 14.97 1 12 1 7.7 1 3.99 3.47 2.18 7.07l3.66 2.84c.87-2.6 3.3-4.53 6.16-4.53z"/>
  </svg>
);

export default function Login({ onLoginSuccess, onShowSignup }: LoginProps) {
  const [mode, setMode] = useState<'login' | 'forgot' | 'mfa' | 'mfa-setup'>('login');
  const [forgotStep, setForgotStep] = useState<'email' | 'otp'>('email');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [mfaCode, setMfaCode] = useState('');
  const [isLoading, setIsLoading] = useState(false);
  const [error, setError] = useState(() => checkSessionExpiry() ?? '');
  const [success, setSuccess] = useState('');
  const [tempToken, setTempToken] = useState('');
  const [otpCode, setOtpCode] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [cooldown, setCooldown] = useState(0);

  // Cooldown countdown timer
  useEffect(() => {
    if (cooldown <= 0) return;
    const timer = setInterval(() => {
      setCooldown(c => {
        if (c <= 1) { clearInterval(timer); return 0; }
        return c - 1;
      });
    }, 1000);
    return () => clearInterval(timer);
  }, [cooldown]);

  // Back from Google: continue with the authenticator code, or show the error
  useEffect(() => {
    const urlParams = new URLSearchParams(window.location.search);
    const [, step, stageToken] = /^#(mfa|mfa-setup|mfa-skip)=(.+)$/.exec(window.location.hash) ?? [];
    const oauthError = urlParams.get('error');

    if (stageToken) {
      window.history.replaceState({}, document.title, '/');
      // This user chose before to sign in without an authenticator
      if (step === 'mfa-skip') {
        fetch('/api/auth/skip-mfa', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ setupToken: stageToken }) })
          .then(async res => {
            const data = await res.json();
            if (!res.ok) throw new Error(data.error);
            onLoginSuccess(data);
          })
          .catch(() => setError('Google sign-in failed. Please try again or use email/password.'));
        return;
      }
      setTempToken(stageToken);
      setMode(step as 'mfa' | 'mfa-setup');
    } else if (oauthError) {
      window.history.replaceState({}, document.title, '/');
      
      // Show specific error messages
      switch (oauthError) {
        case 'oauth_not_configured':
          setError('Google OAuth is not configured. Please contact administrator.');
          break;
        case 'unauthorized_account':
          setError('This Google account is not authorized. Only whitelisted accounts can sign in.');
          break;
        case 'pending_approval':
          setError('This account is waiting for approval by the Super Admin.');
          break;
        case 'max_users_reached':
          setError('Maximum number of admin accounts reached. Contact administrator.');
          break;
        case 'whitelist_not_configured':
          setError('Google OAuth whitelist not configured. Contact administrator.');
          break;
        default:
          setError('Google sign-in failed. Please try again or use email/password.');
      }
    }
  }, []);

  const handleLogin = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    setIsLoading(true);

    try {
      const res = await fetch('/api/auth/login', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ email, password }),
      });

      const data = await res.json();

      if (!res.ok) {
        throw new Error(data.error || 'Login failed');
      }

      if (data.requiresMFA) {
        setTempToken(data.tempToken);
        setMode('mfa');
      } else if (!data.requiresMFASetup) {
        onLoginSuccess(data);
      } else {
        setTempToken(data.setupToken);
        setMode('mfa-setup');
      }
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setIsLoading(false);
    }
  };

  const handleMFAVerify = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    setIsLoading(true);

    try {
      const res = await fetch('/api/auth/verify-mfa', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ tempToken, mfaCode }),
      });

      const data = await res.json();

      if (!res.ok) {
        throw new Error(data.error || 'MFA verification failed');
      }

      onLoginSuccess(data);
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setIsLoading(false);
    }
  };

  const handleForgotPassword = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    setSuccess('');
    setIsLoading(true);

    try {
      const res = await fetch('/api/auth/forgot-password', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ email }),
      });

      const data = await res.json();

      if (!res.ok) {
        if (res.status === 429 && data.cooldown) setCooldown(data.cooldown);
        throw new Error(data.error || 'Failed to send code');
      }

      // Google OAuth account — no password to reset
      if (data.use_google) {
        setError('This account uses Google Sign-In. Click "Continue with Google" on the login page instead.');
        setIsLoading(false);
        return;
      }

      setSuccess(data.message);
      setCooldown(60);
      setForgotStep('otp');
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setIsLoading(false);
    }
  };

  const handleOtpSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    if (!otpCode.trim() || otpCode.length !== 6) { setError('Enter the 6-digit code'); return; }
    const problem = passwordError(newPassword);
    if (problem) { setError(problem); return; }
    setIsLoading(true);

    try {
      const res = await fetch('/api/auth/reset-password', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ email, otp: otpCode, newPassword }),
      });

      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Failed to reset password');

      setSuccess('Password updated! Redirecting to login...');
      setTimeout(() => {
        setMode('login');
        setForgotStep('email');
        setOtpCode('');
        setNewPassword('');
        setSuccess('');
      }, 2000);
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setIsLoading(false);
    }
  };

  const handleGoogleLogin = () => {
    window.location.href = '/api/auth/google';
  };

  const backToLogin = () => {
    setMode('login'); setForgotStep('email'); setError(''); setSuccess(''); setOtpCode(''); setNewPassword(''); setCooldown(0);
  };

  return (
    <AuthLayout>
      <div key={mode + forgotStep} className="fade-in flex flex-col gap-5">
        {mode === 'login' && (
          <>
            <AuthHeading title="Sign in to your clinic">For doctors and staff of ABCare Clinic.</AuthHeading>
            {error && <Notice tone="danger">{error}</Notice>}
            <form onSubmit={handleLogin} className="flex flex-col gap-5">
              <Input label="Work email" size="lg" type="text" inputMode="email" autoComplete="username" required
                value={email} onChange={e => setEmail(e.target.value)} />
              <PasswordInput label="Password" autoComplete="current-password" required
                value={password} onChange={e => setPassword(e.target.value)}
                labelAside={<button type="button" className={LINK} onClick={() => { setMode('forgot'); setError(''); }}>Forgot password?</button>} />
              <Button type="submit" variant="primary" size="lg" disabled={isLoading}>
                {isLoading ? <><Spinner />Signing in…</> : 'Sign in'}
              </Button>
            </form>
            <div className="flex items-center gap-3 text-12 text-text-muted before:h-px before:flex-1 before:bg-border after:h-px after:flex-1 after:bg-border">
              or
            </div>
            <Button size="lg" onClick={handleGoogleLogin}><GoogleLogo />Continue with Google</Button>
            <SignupLink onClick={onShowSignup} />
          </>
        )}

        {mode === 'forgot' && (
          <>
            <BackButton onClick={backToLogin} />
            {forgotStep === 'email' ? (
              <>
                <AuthHeading title="Reset your password">Enter your work email and we'll send a 6-digit code.</AuthHeading>
                {error && <Notice tone="danger">{error}</Notice>}
                <form onSubmit={handleForgotPassword} className="flex flex-col gap-5">
                  <Input label="Work email" size="lg" type="email" autoComplete="username" required autoFocus
                    value={email} onChange={e => setEmail(e.target.value)} />
                  <Button type="submit" variant="primary" size="lg" disabled={isLoading || cooldown > 0}>
                    {isLoading ? <><Spinner />Sending code…</> : cooldown > 0 ? `Resend in ${cooldown}s` : 'Send code'}
                  </Button>
                </form>
              </>
            ) : (
              <>
                <AuthHeading title="Set a new password">Enter the 6-digit code from the email and a new password.</AuthHeading>
                {error && <Notice tone="danger">{error}</Notice>}
                {success && !error && <Notice tone="success">{success}</Notice>}
                <form onSubmit={handleOtpSubmit} className="flex flex-col gap-5">
                  <CodeInput label="Verification code" value={otpCode} onChange={setOtpCode} required autoFocus />
                  <PasswordInput label="New password" autoComplete="new-password" required minLength={12}
                    value={newPassword} onChange={e => setNewPassword(e.target.value)} />
                  <PasswordChecklist value={newPassword} />
                  <Button type="submit" variant="primary" size="lg"
                    disabled={isLoading || otpCode.length !== 6 || newPassword.length < 12}>
                    {isLoading ? <><Spinner />Updating…</> : 'Set new password'}
                  </Button>
                  <button type="button" className={LINK} disabled={cooldown > 0}
                    onClick={() => { setForgotStep('email'); setError(''); setOtpCode(''); }}>
                    {cooldown > 0 ? `Resend code in ${cooldown}s` : "Didn't get the code? Send again"}
                  </button>
                </form>
              </>
            )}
          </>
        )}

        {/* First sign in without an authenticator */}
        {mode === 'mfa-setup' && <MfaSetup setupToken={tempToken} onDone={onLoginSuccess} onBack={backToLogin} />}

        {mode === 'mfa' && (
          <>
            <BackButton onClick={() => { setMode('login'); setError(''); setMfaCode(''); }} />
            <AuthHeading title="Enter your code">Open your authenticator app and enter the 6-digit code.</AuthHeading>
            {error && <Notice tone="danger">{error}</Notice>}
            <form onSubmit={handleMFAVerify} className="flex flex-col gap-5">
              <CodeInput label="Verification code" value={mfaCode} onChange={setMfaCode} required autoFocus />
              <Button type="submit" variant="primary" size="lg" disabled={isLoading || mfaCode.length !== 6}>
                {isLoading ? <><Spinner />Verifying…</> : 'Verify and continue'}
              </Button>
            </form>
          </>
        )}
      </div>
    </AuthLayout>
  );
}

function BackButton({ onClick }: { onClick: () => void }) {
  return (
    <Button variant="ghost" size="sm" className="-ml-3 self-start" onClick={onClick}><ArrowLeft />Back to sign in</Button>
  );
}
