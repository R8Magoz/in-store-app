import { STOCK_LEVEL_FILL_CLASS, stockLevel } from '../lib/stockLevel';
import { stockBarStatusLabel } from './stockBarStatus';

export { stockBarStatusLabel };

type Props = {
  /** Null / undefined → no value (no bar). */
  actual: number | null | undefined;
  minimo: number;
  /** Optional maximum: adds a "Máx." marker, and the scale goes up to it. */
  maximo?: number | null;
  preview?: number | null;
  unidad?: string;
};

/**
 * Stock against the minimum and, when set, the maximum (target_stock is unused).
 * Scale: 0 to the maximum when there is one, otherwise 0 to 2 × minimum.
 * The fill takes the status colour (lib/stockLevel.ts). The status text lives next to the bar.
 * No value, or neither a minimum nor a maximum → render nothing.
 */
export function StockBar({ actual, minimo, maximo = null, preview = null }: Props) {
  const fillValue = preview != null ? preview : actual;
  if (fillValue == null || Number.isNaN(Number(fillValue))) {
    return null;
  }
  const hasMin = minimo > 0;
  const hasMax = maximo != null && maximo > 0;
  if (!hasMin && !hasMax) {
    return null;
  }

  const value = Number(fillValue);
  const scaleMax = hasMax ? Number(maximo) : minimo * 2;
  const pct = (v: number) => Math.min(100, Math.max(0, (v / scaleMax) * 100));
  const fillPct = pct(value);
  const barClass = STOCK_LEVEL_FILL_CLASS[stockLevel(value, minimo, maximo)];
  const markers = [
    ...(hasMin ? [{ label: 'Mín.', at: pct(minimo) }] : []),
    ...(hasMax ? [{ label: 'Máx.', at: pct(Number(maximo)) }] : []),
  ];

  return (
    <div className="space-y-1 min-w-[7rem]" data-testid="stock-bar">
      <div className="relative h-3 bg-harina rounded-full border border-border">
        <div
          className={`absolute inset-y-0 left-0 rounded-full ${barClass}`}
          style={{ width: `${fillPct}%` }}
          data-testid="stock-bar-fill"
        />
        {markers.map((m) => (
          <div
            key={m.label}
            className="absolute top-0 bottom-0 w-0.5 bg-text -translate-x-1/2"
            style={{ left: `${m.at}%` }}
            aria-hidden="true"
          />
        ))}
      </div>
      <div className="relative h-4 text-[10px] font-bold text-text">
        {markers.map((m) => (
          <span
            key={m.label}
            className={`absolute ${m.at >= 95 ? '-translate-x-full' : '-translate-x-1/2'}`}
            style={{ left: `${m.at}%` }}
          >
            {m.label}
          </span>
        ))}
      </div>
    </div>
  );
}

export default StockBar;
