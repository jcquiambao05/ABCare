/** Automatic sign out. The last activity time is in local storage, so all open tabs share it. */
export const TOKEN_KEY = 'mediflow_auth_token';
const ACTIVITY_KEY = 'abccare_last_activity';

export const IDLE_MS = 15 * 60_000;
export const WARNING_MS = 60_000;

export function idleState(lastActivity: number | null, now: number) {
  const left = lastActivity === null ? IDLE_MS : Math.max(0, lastActivity + IDLE_MS - now);
  const status = left === 0 ? 'expired' : left <= WARNING_MS ? 'warning' : 'active';
  return { status, secondsLeft: Math.ceil(left / 1000) } as const;
}

export const currentIdleState = () => idleState(Number(localStorage.getItem(ACTIVITY_KEY)) || null, Date.now());

export const hasRecordedActivity = () => localStorage.getItem(ACTIVITY_KEY) !== null;

export const recordActivity = () => localStorage.setItem(ACTIVITY_KEY, String(Date.now()));

/** Reloads the page, so no patient data or open form stays in memory. */
export function signOutIdle() {
  fetch('/api/auth/logout', { method: 'POST', keepalive: true }).catch(() => { /* the cookie expires with the session */ });
  localStorage.removeItem(TOKEN_KEY);
  sessionStorage.setItem('session_expired', 'idle');
  window.location.replace('/');
}
