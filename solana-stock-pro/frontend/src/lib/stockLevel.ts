/**
 * The three stock statuses, the same words and colours on every screen.
 * Backend mirror: backend/src/services/stockLevel.js (API, emails, order summary). Keep both in step.
 *
 * - En rotura: below the minimum (0 included).
 * - Casi en el mínimo: at the minimum or up to CASI_MINIMO_MARGIN above it.
 * - Por encima del máximo: above the maximum, only when one is set.
 * No minimum: the first two never apply. No maximum: the third never applies.
 * "Valor inusual" is not a status: it is a separate flag (VALOR_INUSUAL_CLASS).
 */
export const CASI_MINIMO_MARGIN = 0.2;

export type StockLevel = 'en_rotura' | 'casi_minimo' | 'encima_maximo' | 'ok';

export function stockLevel(quantity: number, minStock: number, maxStock?: number | null): StockLevel {
  const q = Number(quantity) || 0;
  const min = Number(minStock) || 0;
  const max = maxStock == null ? null : Number(maxStock);
  if (min > 0 && q < min) return 'en_rotura';
  if (max != null && Number.isFinite(max) && q > max) return 'encima_maximo';
  if (min > 0 && q <= min * (1 + CASI_MINIMO_MARGIN) + 1e-9) return 'casi_minimo';
  return 'ok';
}

export const STOCK_LEVEL_LABEL: Record<StockLevel, string> = {
  en_rotura: 'En rotura',
  casi_minimo: 'Casi en el mínimo',
  encima_maximo: 'Por encima del máximo',
  ok: 'Correcto',
};

/** Plain coloured text for each status (never a pill). */
/** Colour edge of a figure card or an Estado row (sets `--edge`; full names so the CSS is kept). */
export const STOCK_LEVEL_EDGE_CLASS: Record<StockLevel, string> = {
  en_rotura: 'panel-edge--en_rotura',
  casi_minimo: 'panel-edge--casi_minimo',
  encima_maximo: 'panel-edge--encima_maximo',
  ok: 'panel-edge--ok',
};

export const STOCK_LEVEL_TEXT_CLASS: Record<StockLevel, string> = {
  en_rotura: 'text-status-rotura',
  casi_minimo: 'text-status-casi',
  encima_maximo: 'text-status-maximo',
  ok: 'text-status-ok',
};

/** Stock bar fill for each status. */
export const STOCK_LEVEL_FILL_CLASS: Record<StockLevel, string> = {
  en_rotura: 'bg-status-rotura',
  casi_minimo: 'bg-status-casi',
  encima_maximo: 'bg-status-maximo',
  ok: 'bg-status-ok',
};

/** "Valor inusual" flag colour (accent), so it never looks like a status. */
export const VALOR_INUSUAL_CLASS = 'text-flag';

/** "Valor inusual": less than a third or more than three times the previous value. A flag, not a status. */
export function isValorInusual(counted: number, previous: number | null | undefined): boolean {
  if (previous == null || previous <= 0) return false;
  return counted < previous / 3 || counted > previous * 3;
}
