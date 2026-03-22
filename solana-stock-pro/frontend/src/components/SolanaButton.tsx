import type { ButtonHTMLAttributes } from 'react';

type Props = ButtonHTMLAttributes<HTMLButtonElement> & {
  variant?: 'primary' | 'secondary' | 'ghost';
};

export function SolanaButton({ variant = 'primary', className = '', children, ...rest }: Props) {
  const base =
    'inline-flex items-center justify-center gap-2 rounded-xl px-4 py-2.5 text-sm font-semibold transition-colors min-h-[44px] disabled:opacity-50 disabled:pointer-events-none';
  const styles = {
    primary: 'bg-solana-primary text-white hover:bg-solana-hover shadow-soft',
    secondary:
      'bg-white text-solana-primary border-2 border-solana-border hover:bg-solana-light',
    ghost: 'bg-transparent text-solana-primary hover:bg-solana-light',
  };
  return (
    <button type="button" className={`${base} ${styles[variant]} ${className}`} {...rest}>
      {children}
    </button>
  );
}
