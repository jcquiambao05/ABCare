import { forwardRef, useId, type InputHTMLAttributes, type LabelHTMLAttributes, type ReactNode, type SelectHTMLAttributes, type TextareaHTMLAttributes } from 'react';

/** Look shared by text fields, selects and text areas */
export const FIELD = 'w-full rounded-control border bg-surface px-3 text-14 text-text placeholder:text-text-muted '
  + 'transition-colors duration-150 ease-out focus:outline-2 focus:outline-offset-1 focus:outline-accent '
  + 'disabled:bg-muted-bg disabled:text-text-muted disabled:cursor-not-allowed';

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
  /** Button inside the right end of the field */
  trailing?: ReactNode;
  inputClassName?: string;
}

export const Input = forwardRef<HTMLInputElement, InputProps>(
  ({ label, labelAside, hint, error, size = 'md', trailing, inputClassName = '', id, className = '', ...props }, ref) => {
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
        <div className="relative">
          <input ref={ref} id={inputId}
            aria-invalid={error ? true : undefined}
            aria-describedby={note ? `${inputId}-note` : undefined}
            className={`${FIELD} ${error ? 'border-danger-strong' : 'border-border'} ${size === 'lg' ? 'h-11' : 'h-9'}
              ${trailing ? 'pr-11' : ''} ${inputClassName}`}
            {...props} />
          {trailing && <span className="absolute inset-y-0 right-1 flex items-center">{trailing}</span>}
        </div>
        <FieldNote id={`${inputId}-note`} error={error} hint={hint} />
      </div>
    );
  },
);
Input.displayName = 'Input';

interface FieldProps {
  label?: ReactNode;
  hint?: ReactNode;
  error?: ReactNode;
}

function FieldNote({ id, error, hint }: { id: string; error?: ReactNode; hint?: ReactNode }) {
  if (!error && !hint) return null;
  return (
    <p id={id} role={error ? 'alert' : undefined} className={`text-12 ${error ? 'text-danger-text' : 'text-text-muted'}`}>
      {error || hint}
    </p>
  );
}

export const Select = forwardRef<HTMLSelectElement, SelectHTMLAttributes<HTMLSelectElement> & FieldProps>(
  ({ label, hint, error, id, className = '', children, ...props }, ref) => {
    const autoId = useId();
    const fieldId = id ?? autoId;
    return (
      <div className={`flex flex-col gap-1.5 ${className}`}>
        {label && <Label htmlFor={fieldId}>{label}</Label>}
        <select ref={ref} id={fieldId} aria-invalid={error ? true : undefined}
          aria-describedby={error || hint ? `${fieldId}-note` : undefined}
          className={`${FIELD} h-9 cursor-pointer ${error ? 'border-danger-strong' : 'border-border'}`} {...props}>
          {children}
        </select>
        <FieldNote id={`${fieldId}-note`} error={error} hint={hint} />
      </div>
    );
  },
);
Select.displayName = 'Select';

export const Textarea = forwardRef<HTMLTextAreaElement, TextareaHTMLAttributes<HTMLTextAreaElement> & FieldProps>(
  ({ label, hint, error, id, className = '', rows = 3, ...props }, ref) => {
    const autoId = useId();
    const fieldId = id ?? autoId;
    return (
      <div className={`flex flex-col gap-1.5 ${className}`}>
        {label && <Label htmlFor={fieldId}>{label}</Label>}
        <textarea ref={ref} id={fieldId} rows={rows} aria-invalid={error ? true : undefined}
          aria-describedby={error || hint ? `${fieldId}-note` : undefined}
          className={`${FIELD} resize-y py-2 ${error ? 'border-danger-strong' : 'border-border'}`} {...props} />
        <FieldNote id={`${fieldId}-note`} error={error} hint={hint} />
      </div>
    );
  },
);
Textarea.displayName = 'Textarea';
