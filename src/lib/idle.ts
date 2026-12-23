import { clearUnsaved } from './unsaved.js';

/** Automatic sign out. The last activity time is in local storage, so all open tabs share it. */
const SESSION_KEY = 'abccare_session';
const ACTIVITY_KEY = 'abccare_last_activity';

export const IDLE_MS = 15 * 60_000;
export const WARNING_MS = 60_000;

export function idleState(lastActivity: number | null, now: number) {
  const left = lastActivity === null ? IDLE_MS : Math.max(0, lastActivity + IDLE_MS - now);
  const status = left === 0 ? 'expired' : left <= WARNING_MS ? 'warning' : 'active';
  return { status, secondsLeft: Math.ceil(left / 1000) } as const;
}

export const currentIdleState = () => idleState(Number(localStorage.getItem(ACTIVITY_KEY)) || null, Date.now());

export const recordActivity = () => localStorage.setItem(ACTIVITY_KEY, String(Date.now()));

/**
 * The session itself is a cookie that this code cannot read. This mark only says that
 * someone signed in on this browser. It is different for each sign in, so tabs notice a change.
 */
export const currentSession = () => localStorage.getItem(SESSION_KEY);

export function startSession(userId: string) {
  recordActivity(); // before the mark, so other tabs do not see an old time
  const session = `${userId}:${Date.now()}`;
  localStorage.setItem(SESSION_KEY, session);
  return session;
}

export function endSession() {
  clearUnsaved();
  localStorage.removeItem(SESSION_KEY);
  fetch('/api/auth/logout', { method: 'POST', keepalive: true }).catch(() => { /* the cookie expires with the session */ });
}

/** Reloads the page, so no patient data or open form stays in memory. */
export function signOutIdle() {
  endSession();
  sessionStorage.setItem('session_expired', 'idle');
  window.location.replace('/');
}
