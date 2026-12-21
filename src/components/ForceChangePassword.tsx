import React, { useState } from 'react';
import { Lock, Eye, EyeOff, Loader2, ShieldAlert } from 'lucide-react';

interface Props {
  token: string;
  onChanged: (token: string) => void;
}

export default function ForceChangePassword({ token, onChanged }: Props) {
  const [current, setCurrent] = useState('');
  const [newPw, setNewPw] = useState('');
  const [confirm, setConfirm] = useState('');
  const [showCurrent, setShowCurrent] = useState(false);
  const [showNew, setShowNew] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');

  const requirements = [
    { label: 'At least 12 characters', met: newPw.length >= 12 },
    { label: 'One uppercase letter', met: /[A-Z]/.test(newPw) },
    { label: 'One lowercase letter', met: /[a-z]/.test(newPw) },
    { label: 'One number', met: /[0-9]/.test(newPw) },
    { label: 'One special character', met: /[^a-zA-Z0-9]/.test(newPw) },
  ];
  const allMet = requirements.every(r => r.met) && newPw === confirm && newPw !== current;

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
    <div className="min-h-screen bg-zinc-950 flex items-center justify-center p-4">
      <div className="bg-white rounded-2xl shadow-2xl w-full max-w-sm p-8">
        {/* Header */}
        <div className="flex flex-col items-center text-center mb-6">
          <div className="w-14 h-14 bg-amber-100 rounded-2xl flex items-center justify-center mb-3">
            <ShieldAlert className="w-7 h-7 text-amber-600" />
          </div>
          <h1 className="text-xl font-bold text-zinc-900">Change Your Password</h1>
          <p className="text-sm text-zinc-500 mt-1">
            You must set a new password before continuing. This is a one-time requirement.
          </p>
        </div>

        {error && (
          <div className="mb-4 px-4 py-3 bg-red-50 border border-red-200 rounded-xl text-sm text-red-700">
            {error}
          </div>
        )}

        <form onSubmit={handleSubmit} className="space-y-4">
          {/* Current password */}
          <div>
            <label className="text-xs font-semibold text-zinc-500 uppercase tracking-wider">
              Current Password
            </label>
            <div className="relative mt-1">
              <Lock className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-zinc-400" />
              <input
                type={showCurrent ? 'text' : 'password'}
                value={current}
                onChange={e => setCurrent(e.target.value)}
                required
                className="w-full pl-10 pr-10 py-2.5 border border-zinc-200 rounded-xl text-sm outline-none focus:border-emerald-400 focus:ring-1 focus:ring-emerald-400/20"
                placeholder="Current password"
              />
              <button type="button" onClick={() => setShowCurrent(v => !v)}
                className="absolute right-3 top-1/2 -translate-y-1/2 text-zinc-400">
                {showCurrent ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
              </button>
            </div>
          </div>

          {/* New password */}
          <div>
            <label className="text-xs font-semibold text-zinc-500 uppercase tracking-wider">
              New Password
            </label>
            <div className="relative mt-1">
              <Lock className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-zinc-400" />
              <input
                type={showNew ? 'text' : 'password'}
                value={newPw}
                onChange={e => setNewPw(e.target.value)}
                required
                className="w-full pl-10 pr-10 py-2.5 border border-zinc-200 rounded-xl text-sm outline-none focus:border-emerald-400 focus:ring-1 focus:ring-emerald-400/20"
                placeholder="New strong password"
              />
              <button type="button" onClick={() => setShowNew(v => !v)}
                className="absolute right-3 top-1/2 -translate-y-1/2 text-zinc-400">
                {showNew ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
              </button>
            </div>
            {/* Requirements checklist */}
            {newPw && (
              <div className="mt-2 space-y-1">
                {requirements.map(r => (
                  <div key={r.label} className={`flex items-center gap-1.5 text-xs ${r.met ? 'text-emerald-600' : 'text-zinc-400'}`}>
                    <span className={`w-3 h-3 rounded-full flex-shrink-0 ${r.met ? 'bg-emerald-500' : 'bg-zinc-200'}`} />
                    {r.label}
                  </div>
                ))}
              </div>
            )}
          </div>

          {/* Confirm password */}
          <div>
            <label className="text-xs font-semibold text-zinc-500 uppercase tracking-wider">
              Confirm New Password
            </label>
            <div className="relative mt-1">
              <Lock className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-zinc-400" />
              <input
                type="password"
                value={confirm}
                onChange={e => setConfirm(e.target.value)}
                required
                className={`w-full pl-10 py-2.5 border rounded-xl text-sm outline-none focus:ring-1 ${
                  confirm && confirm !== newPw
                    ? 'border-red-300 focus:border-red-400 focus:ring-red-400/20'
                    : 'border-zinc-200 focus:border-emerald-400 focus:ring-emerald-400/20'
                }`}
                placeholder="Repeat new password"
              />
            </div>
            {confirm && confirm !== newPw && (
              <p className="text-xs text-red-500 mt-1">Passwords do not match</p>
            )}
          </div>

          <button
            type="submit"
            disabled={!allMet || loading}
            className="w-full py-3 bg-emerald-500 hover:bg-emerald-600 disabled:opacity-50 text-white rounded-xl text-sm font-bold transition-colors flex items-center justify-center gap-2 mt-2"
          >
            {loading && <Loader2 className="w-4 h-4 animate-spin" />}
            Set New Password & Continue
          </button>
        </form>
      </div>
    </div>
  );
}
