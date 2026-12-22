import { LOGO_SHAPES, LOGO_VIEW_BOX } from '../lib/logo';

export default function LogoMark({ className = '' }: { className?: string }) {
  return (
    <svg aria-hidden viewBox={LOGO_VIEW_BOX} className={`size-9 shrink-0 text-accent ${className}`}>
      {LOGO_SHAPES.map(({ d, stroke }) => stroke
        ? <path key={d} d={d} fill="none" stroke="currentColor" strokeWidth={stroke} />
        : <path key={d} d={d} fill="currentColor" fillRule="evenodd" />)}
    </svg>
  );
}
