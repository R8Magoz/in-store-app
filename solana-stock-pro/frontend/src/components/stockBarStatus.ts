import { STOCK_LEVEL_LABEL, stockLevel } from '../lib/stockLevel';

/** Status label for a value (shared rule in lib/stockLevel.ts; text never colour-alone). */
export function stockBarStatusLabel(actual: number, minimo: number, maximo?: number | null): string {
  return STOCK_LEVEL_LABEL[stockLevel(actual, minimo, maximo)];
}
