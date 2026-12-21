import type { ButtonHTMLAttributes, ReactNode } from 'react';

interface ButtonProps extends ButtonHTMLAttributes<HTMLButtonElement> {
  variant?: 'primary' | 'secondary' | 'icon';
  children: ReactNode;
}

export function Button({
  variant = 'secondary',
  className = '',
  type = 'button',
  children,
  ...props
}: ButtonProps) {
  const variantClasses =
    variant === 'primary'
      ? 'px-gutter-md py-gutter-sm rounded bg-primary text-on-primary font-label text-label-lg transition-colors duration-120 ease-out hover:bg-primary-container focus-visible:outline focus-visible:outline-1 focus-visible:outline-primary disabled:bg-surface-container disabled:text-outline disabled:border disabled:border-outline-variant disabled:opacity-60 disabled:cursor-not-allowed'
      : variant === 'icon'
        ? 'w-8 h-8 rounded bg-surface-container-low border border-outline-variant text-on-surface-variant transition-colors duration-120 ease-out hover:border-primary hover:text-primary focus-visible:outline focus-visible:outline-1 focus-visible:outline-primary disabled:opacity-50 disabled:cursor-not-allowed'
        : 'px-gutter-md py-gutter-sm rounded bg-surface-container border border-outline-variant text-on-surface font-label text-label-lg transition-colors duration-120 ease-out hover:border-primary hover:text-primary focus-visible:outline focus-visible:outline-1 focus-visible:outline-primary disabled:opacity-50 disabled:cursor-not-allowed';

  return (
    <button
      type={type}
      className={`inline-flex items-center justify-center gap-gutter-xs cursor-pointer ${variantClasses} ${className}`.trim()}
      {...props}
    >
      {children}
    </button>
  );
}
