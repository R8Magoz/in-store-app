type Props = {
  surface?: 'sal' | 'sol' | 'oliva';
  className?: string;
};

/** Logo only on sal / sol / oliva (docs/BRAND.md). */
export function SolanaLogo({ surface = 'sal', className = '' }: Props) {
  const surfaceCls =
    surface === 'sol' ? 'logo-surface logo-surface--sol' : surface === 'oliva' ? 'logo-surface logo-surface--oliva' : 'logo-surface';
  return (
    <span className={`${surfaceCls} ${className}`.trim()}>
      <img src="/logo.png" alt="Solana" />
    </span>
  );
}
