/** Shared StockBar status label (text never colour-alone). */
export function stockBarStatusLabel(actual: number, minimo: number): string {
  if (!(minimo > 0)) return 'Sin mínimo';
  return actual < minimo ? 'Bajo mínimo' : 'OK';
}
