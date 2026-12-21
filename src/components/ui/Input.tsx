import { forwardRef, useId, type InputHTMLAttributes, type LabelHTMLAttributes, type ReactNode } from 'react';

export function Label({ className = '', ...props }: LabelHTMLAttributes<HTMLLabelElement>) {
  return <label className={`text-13 font-medium text-text ${className}`} {...props} />;
}

export interface InputProps extends Omit<InputHTMLAttributes<HTMLInputElement>, 'size'> {
  label?: ReactNode;
  /** Right side of the label row, such as "Forgot password?" */
  labelAside?: ReactNode;
  hint?: ReactNode;
  error?: ReactNode;
  /** md in the app, lg on sign in screens */
  size?: 'md' | 'lg';
}

export const Input = forwardRef<HTMLInputElement, InputProps>(
  ({ label, labelAside, hint, error, size = 'md', id, className = '', ...props }, ref) => {
    const autoId = useId();
    const inputId = id ?? autoId;
    const note = error || hint;
    return (
      <div className={`flex flex-col gap-1.5 ${className}`}>
        {(label || labelAside) && (
          <div className="flex items-baseline justify-between gap-2">
            {label && <Label htmlFor={inputId}>{label}</Label>}
            {labelAside}
          </div>
        )}
        <input ref={ref} id={inputId}
          aria-invalid={error ? true : undefined}
          aria-describedby={note ? `${inputId}-note` : undefined}
          className={`w-full rounded-control border bg-surface px-3 text-14 text-text placeholder:text-text-muted
            transition-colors duration-150 ease-out focus:outline-2 focus:outline-offset-1 focus:outline-accent
            disabled:bg-muted-bg disabled:text-text-muted
            ${error ? 'border-danger-strong' : 'border-border'} ${size === 'lg' ? 'h-11' : 'h-9'}`}
          {...props} />
        {note && (
          <p id={`${inputId}-note`} role={error ? 'alert' : undefined}
            className={`text-12 ${error ? 'text-danger-text' : 'text-text-muted'}`}>
            {note}
          </p>
        )}
      </div>
    );
  },
);
Input.displayName = 'Input';
