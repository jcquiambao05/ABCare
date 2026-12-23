import { useEffect, useState } from 'react';
import { Button, Modal } from './ui';
import { TOKEN_KEY, currentIdleState, hasRecordedActivity, recordActivity, signOutIdle } from '../lib/idle';

const ACTIVITY_EVENTS = ['pointermove', 'pointerdown', 'keydown', 'wheel', 'touchstart'];

/** Render it only while signed in. */
export default function IdleSignOut({ token }: { token: string }) {
  const [secondsLeft, setSecondsLeft] = useState<number | null>(null);

  useEffect(() => {
    let leaving = false;
    let lastRecorded = 0;

    const check = () => {
      if (leaving) return null;
      const { status, secondsLeft } = currentIdleState();
      if (status === 'expired') { leaving = true; signOutIdle(); return null; }
      // Another tab signed out, or another person signed in there
      if (localStorage.getItem(TOKEN_KEY) !== token) { leaving = true; window.location.reload(); return null; }
      setSecondsLeft(status === 'warning' ? secondsLeft : null);
      return status;
    };

    // Checks first: moving the mouse after the limit must not renew the session.
    // During the warning, only the button renews it.
    const onActivity = () => {
      if (Date.now() - lastRecorded < 1000 || check() !== 'active') return;
      lastRecorded = Date.now();
      recordActivity();
    };

    if (!hasRecordedActivity()) recordActivity(); // signed in before this feature existed
    check();
    const timer = setInterval(check, 1000);
    // Browsers slow down timers in hidden tabs
    document.addEventListener('visibilitychange', check);
    ACTIVITY_EVENTS.forEach(e => window.addEventListener(e, onActivity, { capture: true, passive: true }));
    return () => {
      clearInterval(timer);
      document.removeEventListener('visibilitychange', check);
      ACTIVITY_EVENTS.forEach(e => window.removeEventListener(e, onActivity, { capture: true }));
    };
  }, [token]);

  if (secondsLeft === null) return null;

  const stay = () => {
    if (currentIdleState().status === 'expired') { signOutIdle(); return; }
    recordActivity();
    setSecondsLeft(null);
  };

  return (
    <Modal title="Are you still there?" size="sm" role="alertdialog" onClose={stay}
      description="You will be signed out because there was no activity. Unsaved changes will be lost."
      footer={<>
        <Button onClick={signOutIdle}>Sign out now</Button>
        <Button variant="primary" data-autofocus onClick={stay}>Stay signed in</Button>
      </>}>
      <p className="text-14">Signing out in <strong>{secondsLeft}</strong> {secondsLeft === 1 ? 'second' : 'seconds'}.</p>
    </Modal>
  );
}
