import { stockBarStatusLabel } from './stockBarStatus';

export { stockBarStatusLabel };

type Props = {
  /** Null / undefined → no previous value (no bar). */
  actual: number | null | undefined;
  minimo: number;
  preview?: number | null;
  unidad?: string;
};

/**
 * Actual stock against minimum only (target_stock is unused).
 * Scale 0 → 2 × minimum when minimum > 0.
 * No previous value → “Sin registro anterior” (no bar).
 * No minimum → render nothing (“Sin mínimo” lives on the info line).
 * Status (“OK” / “Bajo mínimo”) lives on the info line, not under the bar.
 */
export function StockBar({ actual, minimo, preview = null }: Props) {
  const fillValue = preview != null ? preview : actual;
  if (fillValue == null || Number.isNaN(Number(fillValue))) {
    return <p className="text-sm font-semibold text-text-muted">Sin registro anterior</p>;
  }

  if (!(minimo > 0)) {
    return null;
  }

  const value = Number(fillValue);
  const scaleMax = minimo * 2;
  const pct = (v: number) => Math.min(100, Math.max(0, (v / scaleMax) * 100));
  const fillPct = pct(value);
  const minPct = pct(minimo);
  const below = value < minimo;
  const barClass = below ? 'bg-pending-text' : 'bg-oliva';

  return (
    <div className="space-y-1 min-w-[7rem]">
      <div className="relative h-3 bg-harina rounded-full border border-border">
        <div
          className={`absolute inset-y-0 left-0 rounded-full ${barClass}`}
          style={{ width: `${fillPct}%` }}
        />
        <div
          className="absolute top-0 bottom-0 w-0.5 bg-text -translate-x-1/2"
          style={{ left: `${minPct}%` }}
          aria-hidden="true"
        />
      </div>
      <div className="relative h-4 text-[10px] font-bold text-text">
        <span className="absolute -translate-x-1/2" style={{ left: `${minPct}%` }}>
          Mín.
        </span>
      </div>
    </div>
  );
}

export default StockBar;
