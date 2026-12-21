import { useEffect, useState } from 'react';
import LogoMark from './LogoMark';
import { Spinner } from './ui';

interface Props {
  userName: string | null;
  role: string | null;
  onDone: () => void;
}

const ROLE_LABEL: Record<string, string> = {
  staff: 'Staff',
  admin: 'Doctor',
  superadmin: 'Administrator',
};

export default function LoginTransition({ userName, role, onDone }: Props) {
  const [phase, setPhase] = useState<'enter' | 'hold' | 'exit'>('enter');

  const greeting = (() => {
    const h = new Date().getHours();
    if (h < 12) return 'Good morning';
    if (h < 17) return 'Good afternoon';
    return 'Good evening';
  })();

  const name = userName?.split(' ')[0] || 'there';
  const roleLabel = role ? ROLE_LABEL[role] || role : '';

  useEffect(() => {
    // Phase transitions
    const holdTimer = setTimeout(() => setPhase('hold'), 200);
    const exitTimer = setTimeout(() => setPhase('exit'), 900);
    const doneTimer = setTimeout(() => onDone(), 1400);

    return () => {
      clearTimeout(holdTimer);
      clearTimeout(exitTimer);
      clearTimeout(doneTimer);
    };
  }, [onDone]);

  return (
    <div role="status"
      className={`fixed inset-0 z-[9999] flex flex-col items-center justify-center bg-bg text-center
        transition-opacity duration-200 ease-out ${phase === 'exit' ? 'opacity-0' : 'opacity-100'}`}>
      <div className={`flex flex-col items-center transition-opacity duration-200 ease-out ${phase === 'enter' ? 'opacity-0' : 'opacity-100'}`}>
        <LogoMark className="mb-5" />
        <p className="text-24 font-semibold tracking-[-.01em] text-text">{greeting}, {name}</p>
        {roleLabel && <p className="mt-1 text-14 text-text-muted">Signed in as {roleLabel}</p>}
        <Spinner className="mt-6 size-[18px] text-accent" />
      </div>
    </div>
  );
}
