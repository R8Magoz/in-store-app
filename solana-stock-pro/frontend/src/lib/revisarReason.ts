/**
 * Revisar y enviar: why a saved value goes under "Revisa estos productos", in its colour.
 * Valor inusual (more than 3 times up or down from Antes) first, then En rotura, then
 * Por encima del máximo. Null when it needs no second look ("El resto").
 */
import { STOCK_LEVEL_LABEL, STOCK_LEVEL_TEXT_CLASS, VALOR_INUSUAL_CLASS, isValorInusual, stockLevel } from './stockLevel';

export type RevisarReason = { kind: 'inusual' | 'en_rotura' | 'encima_maximo'; text: string; className: string };

export function revisarReason(
  product: { lastCountedQty?: number | null; minStock: number; maxStock?: number | null },
  qty: number,
  withUnit: (n: number) => string,
): RevisarReason | null {
  const antes = product.lastCountedQty != null ? Number(product.lastCountedQty) : null;
  if (antes != null && isValorInusual(qty, antes)) {
    return { kind: 'inusual', text: `Valor inusual, antes ${withUnit(antes)}`, className: VALOR_INUSUAL_CLASS };
  }
  const level = stockLevel(qty, product.minStock, product.maxStock);
  if (level === 'en_rotura') {
    return {
      kind: 'en_rotura',
      text: `${STOCK_LEVEL_LABEL.en_rotura}, mínimo ${withUnit(product.minStock)}`,
      className: STOCK_LEVEL_TEXT_CLASS.en_rotura,
    };
  }
  if (level === 'encima_maximo' && product.maxStock != null) {
    return {
      kind: 'encima_maximo',
      text: `${STOCK_LEVEL_LABEL.encima_maximo}, ${withUnit(Number(product.maxStock))}`,
      className: STOCK_LEVEL_TEXT_CLASS.encima_maximo,
    };
  }
  return null;
}
