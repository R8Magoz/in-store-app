import { barGeometry } from '../lib/stockBar';
import { STOCK_LEVEL_FILL_CLASS } from '../lib/stockLevel';
import { stockBarStatusLabel } from './stockBarStatus';

export { stockBarStatusLabel };

type Props = {
  /** Null / undefined → no value (no bar). */
  actual: number | null | undefined;
  minimo: number;
  /** Optional maximum: a "Máx." tick, and the scale goes up to it. */
  maximo?: number | null;
  /** Formats a tick value ("8", "2,5"). */
  fmt?: (n: number) => string;
};

/**
 * Conteo card v2 bar: full width, the fill is the value (Ahora, or Antes when nothing is entered)
 * in its status colour, and it moves as the value changes. Ticks mark Mín. and Máx.; without a
 * maximum the scale goes to 1,5 × the minimum and there is no Máx. tick. Neither: no bar.
 * The tick labels never wrap.
 */
export function StockBar({ actual, minimo, maximo = null, fmt = (n) => String(n).replace('.', ',') }: Props) {
  if (actual == null || Number.isNaN(Number(actual))) return null;
  const g = barGeometry(Number(actual), minimo, maximo);
  if (!g) return null;
  const ticks = [
    ...(g.minPct != null ? [{ key: 'min', label: `Mín. ${fmt(minimo)}`, at: g.minPct }] : []),
    ...(g.maxPct != null ? [{ key: 'max', label: `Máx. ${fmt(Number(maximo))}`, at: g.maxPct }] : []),
  ];
  const align = (at: number) => (at >= 92 ? '-translate-x-full' : at <= 8 ? '' : '-translate-x-1/2');

  return (
    <div className="stock-bar" data-testid="stock-bar" data-level={g.level}>
      <div className="stock-bar__track" data-testid="stock-bar-track">
        <div
          className={`stock-bar__fill ${STOCK_LEVEL_FILL_CLASS[g.level]}`}
          style={{ width: `${g.fillPct}%` }}
          data-testid="stock-bar-fill"
        />
        {ticks.map((t) => (
          <div key={t.key} className="stock-bar__tick" style={{ left: `${t.at}%` }} aria-hidden="true" />
        ))}
      </div>
      <div className="stock-bar__labels">
        {ticks.map((t) => (
          <span
            key={t.key}
            className={`stock-bar__label ${align(t.at)}`}
            style={{ left: `${t.at}%` }}
            data-testid={`stock-bar-${t.key}`}
          >
            {t.label}
          </span>
        ))}
      </div>
    </div>
  );
}

export default StockBar;
