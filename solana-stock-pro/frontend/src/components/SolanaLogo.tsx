type Props = {
  surface?: 'sal' | 'sol' | 'oliva';
  /** `header`: no surface padding, 36px tall (32px below 640px) so it lines up with the page content. */
  variant?: 'surface' | 'header';
  className?: string;
};

/** Logo only on sal / sol / oliva (docs/BRAND.md). */
export function SolanaLogo({ surface = 'sal', variant = 'surface', className = '' }: Props) {
  if (variant === 'header') {
    return (
      <span className={`logo-header ${className}`.trim()}>
        <img src="/logo.png" alt="Solana" />
      </span>
    );
  }
  const surfaceCls =
    surface === 'sol' ? 'logo-surface logo-surface--sol' : surface === 'oliva' ? 'logo-surface logo-surface--oliva' : 'logo-surface';
  return (
    <span className={`${surfaceCls} ${className}`.trim()}>
      <img src="/logo.png" alt="Solana" />
    </span>
  );
}
