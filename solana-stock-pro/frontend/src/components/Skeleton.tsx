/**
 * Skeleton — loading placeholder for lists and cards. No bare "Cargando…" text.
 * Props: rows? (default 3), className?, label? (accessible name, default "Cargando").
 */
type Props = {
  rows?: number;
  className?: string;
  label?: string;
};

const rowTone = ['opacity-100', 'opacity-80', 'opacity-60', 'opacity-50', 'opacity-40'];

export function Skeleton({ rows = 3, className = '', label = 'Cargando' }: Props) {
  return (
    <div className={`space-y-3 ${className}`.trim()} aria-busy="true" aria-label={label}>
      {Array.from({ length: rows }, (_, i) => (
        <div
          key={i}
          className={`h-20 rounded-[var(--radius-card)] bg-sal border border-border-light ${rowTone[Math.min(i, rowTone.length - 1)]}`}
        />
      ))}
    </div>
  );
}

export default Skeleton;
