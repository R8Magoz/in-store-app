import { stockBarStatusLabel } from './stockBarStatus';

export { stockBarStatusLabel };

type Props = {
  actual: number;
  minimo: number;
  preview?: number | null;
  unidad?: string;
};

/**
 * Actual stock against minimum only (target_stock is unused).
 * Scale 0 → 2 × minimum when minimum > 0; otherwise "Sin mínimo".
 * Status is always text ("Bajo mínimo" / "OK"), never colour alone.
 */
export function StockBar({ actual, minimo, preview = null }: Props) {
  if (!(minimo > 0)) {
    return <p className="text-sm font-semibold text-text-muted">Sin mínimo</p>;
  }

  const scaleMax = minimo * 2;
  const pct = (v: number) => Math.min(100, Math.max(0, (v / scaleMax) * 100));
  const fillValue = preview != null ? preview : actual;
  const fillPct = pct(fillValue);
  const minPct = pct(minimo);
  const below = fillValue < minimo;
  const barClass = below ? 'bg-pending-text' : 'bg-oliva';
  const statusLabel = stockBarStatusLabel(fillValue, minimo);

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
        <span className={`absolute right-0 ${below ? 'text-pending-text' : 'text-approved-text'}`}>
          {statusLabel}
        </span>
      </div>
    </div>
  );
}

export default StockBar;
