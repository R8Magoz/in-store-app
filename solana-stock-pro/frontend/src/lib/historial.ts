/**
 * Historial: the list of sent counts (who counted when) and one count's overview.
 * Pure helpers so the wording, the order and the statuses are unit-tested.
 */
import type { CountLine, CountSession } from '../api/client';
import { stockLevel, type StockLevel } from './stockLevel';

export function plural(n: number, one: string, many: string) {
  return `${new Intl.NumberFormat('es-ES').format(n)} ${n === 1 ? one : many}`;
}

/** Phone card line: "71 productos, 3 en rotura". */
export function resumenConteo(lineCount: number, enRotura: number) {
  return `${plural(lineCount, 'producto', 'productos')}, ${new Intl.NumberFormat('es-ES').format(enRotura)} en rotura`;
}

/** When a count happened: an abandoned count belongs to the day it was started. */
export function momentoConteo(session: Pick<CountSession, 'status' | 'startedAt' | 'submittedAt' | 'closedAt'>) {
  if (session.status === 'abandonado') return session.startedAt;
  return session.submittedAt || session.closedAt || session.startedAt;
}

export function corregido(session: Pick<CountSession, 'revision' | 'correctionCount'>) {
  return (session.revision ?? 0) > 1 || (session.correctionCount ?? 0) > 0;
}

/** A product's status in the overview; "sin_limites" when it has neither a minimum nor a maximum. */
export type EstadoFila = StockLevel | 'sin_limites';

export const ESTADO_FILA_LABEL: Record<EstadoFila, string> = {
  en_rotura: 'En rotura',
  casi_minimo: 'Casi en el mínimo',
  encima_maximo: 'Por encima del máximo',
  ok: 'Correcto',
  sin_limites: 'Sin mínimo',
};

export function estadoFila(line: Pick<CountLine, 'countedQty' | 'minStock' | 'maxStock'>): EstadoFila {
  const min = Number(line.minStock ?? 0) || 0;
  const max = line.maxStock == null ? null : Number(line.maxStock);
  if (min <= 0 && (max == null || !Number.isFinite(max))) return 'sin_limites';
  return stockLevel(Number(line.countedQty), min, max);
}

export type FilaResumen = {
  productId: string;
  name: string;
  qty: number;
  unit: string;
  compulsory: boolean;
  estado: EstadoFila;
};

/**
 * The overview rows: compulsory products first, then the optional ones, each group in the order
 * the API gives (the count order). An abandoned count shows only the products that were saved.
 */
export function filasResumen(lines: CountLine[], opts: { soloGuardados?: boolean } = {}): FilaResumen[] {
  const rows = lines
    .filter((l) => !opts.soloGuardados || l.reviewed)
    .map((l) => ({
      productId: l.productId,
      name: l.productName || 'Sin nombre',
      qty: Number(l.countedQty) || 0,
      unit: l.unitAbrev || '',
      compulsory: l.compulsory === true,
      estado: estadoFila(l),
    }));
  return [...rows.filter((r) => r.compulsory), ...rows.filter((r) => !r.compulsory)];
}
