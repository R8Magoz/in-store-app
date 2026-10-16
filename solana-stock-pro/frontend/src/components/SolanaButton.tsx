import type { ButtonHTMLAttributes } from 'react';

type Props = ButtonHTMLAttributes<HTMLButtonElement> & {
  variant?: 'primary' | 'secondary' | 'accent' | 'danger' | 'sm' | 'ghost';
};

const variantClass: Record<NonNullable<Props['variant']>, string> = {
  primary: 'btn-primary',
  secondary: 'btn-secondary',
  accent: 'btn-accent',
  danger: 'btn-danger',
  sm: 'btn-sm',
  ghost: 'btn-secondary !border-transparent hover:!bg-alpha-teja-7',
};

export function SolanaButton({ variant = 'primary', className = '', children, ...rest }: Props) {
  return (
    <button type="button" className={`${variantClass[variant]} ${className}`.trim()} {...rest}>
      {children}
    </button>
  );
}
