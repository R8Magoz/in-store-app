/**
 * The three stock statuses, one rule for the whole app (API, emails, order summary).
 * The frontend mirror is frontend/src/lib/stockLevel.ts: keep both in step.
 *
 * - en_rotura: below the minimum (0 included).
 * - casi_minimo: at the minimum or up to CASI_MINIMO_MARGIN above it.
 * - encima_maximo: above the maximum, only when one is set.
 * - ok: anything else. No minimum: the first two never apply. No maximum: the third never applies.
 */
export const CASI_MINIMO_MARGIN = 0.2;

export const STOCK_STATUS_LABELS = {
  en_rotura: 'En rotura',
  casi_minimo: 'Casi en el mínimo',
  encima_maximo: 'Por encima del máximo',
  ok: 'OK',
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
