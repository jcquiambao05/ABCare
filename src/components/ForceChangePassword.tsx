import React, { useState } from 'react';
import AuthLayout, { AuthHeading } from './AuthLayout';
import { PASSWORD_RULES, PasswordChecklist, PasswordInput } from './AuthFields';
import { Button, Notice, Spinner } from './ui';

interface Props {
  token: string;
  onChanged: (token: string) => void;
}

export default function ForceChangePassword({ token, onChanged }: Props) {
  const [current, setCurrent] = useState('');
  const [newPw, setNewPw] = useState('');
  const [confirm, setConfirm] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');

  const allMet = PASSWORD_RULES.every(rule => rule.test(newPw)) && newPw === confirm && newPw !== current;

  // Errors appear after leaving a field, not while it is still empty
  const [touched, setTouched] = useState({ newPw: false, confirm: false });
  const samePassword = touched.newPw && newPw !== '' && newPw === current;
  const mismatch = touched.confirm && confirm !== '' && confirm !== newPw;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!allMet) return;
    if (newPw !== confirm) { setError('Passwords do not match'); return; }
    setLoading(true); setError('');
    try {
      const res = await fetch('/api/auth/change-password', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
        body: JSON.stringify({ currentPassword: current, newPassword: newPw }),
      });
      const data = await res.json();
      if (!res.ok) { setError(data.error || 'Failed to change password'); return; }
      onChanged(data.token);
    } catch {
      setError('Network error. Please try again.');
    } finally {
      setLoading(false);
    }
  };

  return (
    <AuthLayout>
      <div className="fade-in flex flex-col gap-5">
        <AuthHeading title="Change your password">Set a new password before you continue. You only need to do this once.</AuthHeading>
        {error && <Notice tone="danger">{error}</Notice>}
        <form onSubmit={handleSubmit} className="flex flex-col gap-5">
          <PasswordInput label="Current password" autoComplete="current-password" required autoFocus
            value={current} onChange={e => setCurrent(e.target.value)} />
          <PasswordInput label="New password" autoComplete="new-password" required
            value={newPw} onChange={e => setNewPw(e.target.value)}
            onBlur={() => setTouched(t => ({ ...t, newPw: true }))}
            error={samePassword && 'Use a password that is different from the current one'} />
          <PasswordChecklist value={newPw} />
          <PasswordInput label="Confirm new password" autoComplete="new-password" required
            value={confirm} onChange={e => setConfirm(e.target.value)}
            onBlur={() => setTouched(t => ({ ...t, confirm: true }))}
            error={mismatch && 'Passwords do not match'} />
          <Button type="submit" variant="primary" size="lg" disabled={!allMet || loading}>
            {loading ? <><Spinner />Saving…</> : 'Set new password'}
          </Button>
        </form>
      </div>
    </AuthLayout>
  );
}
