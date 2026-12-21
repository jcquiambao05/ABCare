import { forwardRef, type ButtonHTMLAttributes } from 'react';

const VARIANTS = {
  primary:   'border-transparent bg-accent text-on-accent hover:bg-accent-hover',
  secondary: 'border-border bg-surface text-text hover:bg-muted-bg',
  ghost:     'border-transparent bg-transparent text-text-3 hover:bg-muted-bg hover:text-text',
  // Only inside dialogs that confirm a destructive action
  danger:    'border-transparent bg-danger-strong text-white hover:opacity-90',
};

const SIZES = {
  sm: 'h-[30px] px-3 text-13',
  md: 'h-9 px-3.5 text-14',
  lg: 'h-11 px-4 text-14', // sign in screens
};

const ICON_SIZES = { sm: 'size-[30px]', md: 'size-9', lg: 'size-11' };

const BASE = 'inline-flex items-center justify-center gap-1.5 shrink-0 whitespace-nowrap rounded-control border '
  + 'font-medium cursor-pointer transition duration-150 ease-out '
  + 'disabled:opacity-50 disabled:cursor-not-allowed [&_svg]:size-4 [&_svg]:shrink-0';

/** The same look for links, such as "Call" and "Open file" */
export const buttonClass = (variant: keyof typeof VARIANTS = 'secondary', size: keyof typeof SIZES = 'md') =>
  `${BASE} ${VARIANTS[variant]} ${SIZES[size]}`;

export interface ButtonProps extends ButtonHTMLAttributes<HTMLButtonElement> {
  variant?: keyof typeof VARIANTS;
  size?: keyof typeof SIZES;
}

export const Button = forwardRef<HTMLButtonElement, ButtonProps>(
  ({ variant = 'secondary', size = 'md', type = 'button', className = '', ...props }, ref) => (
    <button ref={ref} type={type} className={`${BASE} ${VARIANTS[variant]} ${SIZES[size]} ${className}`} {...props} />
  ),
);
Button.displayName = 'Button';

export interface IconButtonProps extends Omit<ButtonProps, 'aria-label'> {
  /** Read by screen readers and shown on hover */
  label: string;
}

export const IconButton = forwardRef<HTMLButtonElement, IconButtonProps>(
  ({ label, variant = 'ghost', size = 'md', type = 'button', className = '', ...props }, ref) => (
    <button ref={ref} type={type} aria-label={label} title={label}
      className={`${BASE} ${VARIANTS[variant]} ${ICON_SIZES[size]} ${className}`} {...props} />
  ),
);
IconButton.displayName = 'IconButton';
