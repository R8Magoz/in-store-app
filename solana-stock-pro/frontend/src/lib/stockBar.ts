/**
 * Conteo card: the live stock bar (pure, unit-tested). The card shows no text under it.
 *
 * Scale: 0 to the maximum when there is one; otherwise 0 to 1,5 × the minimum (no Máx. tick).
 * With neither a minimum nor a maximum there is no bar.
 */
import { stockLevel, type StockLevel } from './stockLevel';

export const NO_MAX_SCALE = 1.5;

export type BarGeometry = {
  /** Width of the fill, 0 to 100. */
  fillPct: number;
  /** Position of the Mín. tick, or null without a minimum. */
  minPct: number | null;
  /** Position of the Máx. tick, or null without a maximum. */
  maxPct: number | null;
  level: StockLevel;
};

export function barGeometry(value: number, minimo: number, maximo: number | null | undefined): BarGeometry | null {
  const hasMin = minimo > 0;
  const hasMax = maximo != null && Number.isFinite(Number(maximo)) && Number(maximo) > 0;
  if (!hasMin && !hasMax) return null;
  const scale = hasMax ? Number(maximo) : minimo * NO_MAX_SCALE;
  const pct = (v: number) => Math.min(100, Math.max(0, (v / scale) * 100));
  return {
    fillPct: pct(Number(value) || 0),
    minPct: hasMin ? pct(minimo) : null,
    maxPct: hasMax ? pct(Number(maximo)) : null,
    level: stockLevel(Number(value) || 0, minimo, hasMax ? Number(maximo) : null),
  };
}
