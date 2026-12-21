/** On/off switch. The label is read by screen readers; write it next to the switch too. */
export function Toggle({ checked, onChange, label, disabled }: {
  checked: boolean;
  onChange: (checked: boolean) => void;
  label: string;
  disabled?: boolean;
}) {
  return (
    <button type="button" role="switch" aria-checked={checked} aria-label={label} disabled={disabled} onClick={() => onChange(!checked)}
      className={`relative h-5 min-h-0! w-9 shrink-0 cursor-pointer rounded-full border transition-colors duration-150 ease-out
        disabled:cursor-not-allowed disabled:opacity-50 ${checked ? 'border-accent bg-accent' : 'border-text-muted bg-muted-bg'}`}>
      <span aria-hidden className={`absolute top-1/2 size-3.5 -translate-y-1/2 rounded-full transition-[left] duration-150 ease-out
        ${checked ? 'left-[18px] bg-on-accent' : 'left-0.5 bg-text-muted'}`} />
    </button>
  );
}
