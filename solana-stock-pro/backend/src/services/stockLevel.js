/**
 * The three stock statuses, one rule for the whole app (API, emails, order summary).
 * The frontend mirror is frontend/src/lib/stockLevel.ts: keep both in step.
 *
 * - en_rotura: below the minimum (0 included).
 * - casi_minimo: at the minimum or up to CASI_MINIMO_MARGIN above it.
 * - encima_maximo: above the maximum, only when one is set.
 * - ok ("Correcto"): anything else. No minimum: the first two never apply. No maximum: the third never applies.
 */
export const CASI_MINIMO_MARGIN = 0.2;

export const STOCK_STATUS_LABELS = {
  en_rotura: 'En rotura',
  casi_minimo: 'Casi en el mínimo',
  encima_maximo: 'Por encima del máximo',
  ok: 'Correcto',
};

export function stockStatus(quantity, minStock, maxStock = null) {
  const q = Number(quantity) || 0;
  const min = Number(minStock) || 0;
  const max = maxStock == null || maxStock === '' ? null : Number(maxStock);
  if (min > 0 && q < min) return 'en_rotura';
  if (max != null && Number.isFinite(max) && q > max) return 'encima_maximo';
  if (min > 0 && q <= min * (1 + CASI_MINIMO_MARGIN) + 1e-9) return 'casi_minimo';
  return 'ok';
}

/**
 * Status colours for emails (email clients need literal colours). Same values as the
 * frontend tokens --color-status-* and --color-flag (docs/BRAND.md, "Stock statuses").
 */
export const STOCK_STATUS_COLOURS = {
  en_rotura: '#B42318',
  casi_minimo: '#876A00',
  encima_maximo: '#C2410C',
  ok: '#2F6B3F',
};
export const VALOR_INUSUAL_COLOUR = '#4E5596';

/** "Valor inusual": under a third, or over three times, the previous registered value. */
export function isValorInusual(counted, previous) {
  if (previous == null || !(Number(previous) > 0)) return false;
  const c = Number(counted) || 0;
  const p = Number(previous);
  return c < p / 3 || c > p * 3;
}
