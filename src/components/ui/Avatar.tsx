import { initialsOf } from '../../lib/format';

const SIZES = {
  sm: 'size-7 text-11',
  md: 'size-8 text-12',
  lg: 'size-12 text-16',
};

/** Decorative: always place it next to the written name */
export function Avatar({ name, src, size = 'md', selected = false, className = '' }: {
  name: string | null | undefined;
  src?: string | null;
  size?: keyof typeof SIZES;
  selected?: boolean;
  className?: string;
}) {
  return (
    <span aria-hidden className={`inline-flex shrink-0 items-center justify-center overflow-hidden rounded-full font-semibold
      ${selected ? 'bg-accent-soft-2 text-accent-text' : 'bg-muted-bg text-text-2'} ${SIZES[size]} ${className}`}>
      {src ? <img src={src} alt="" className="size-full object-cover" /> : initialsOf(name)}
    </span>
  );
}
