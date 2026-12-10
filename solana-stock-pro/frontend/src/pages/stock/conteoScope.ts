import type { StockProduct } from '../../api/client';

/** Madrid weekday 0=Sun … 6=Sat (see madridIsoWeekday for compulsory days). */
export function madridWeekday(at = new Date()): number {
  const weekday = new Intl.DateTimeFormat('en-US', {
    timeZone: 'Europe/Madrid',
    weekday: 'short',
  }).format(at);
  const map: Record<string, number> = {
    Sun: 0,
    Mon: 1,
    Tue: 2,
    Wed: 3,
    Thu: 4,
    Fri: 5,
    Sat: 6,
  };
  return map[weekday] ?? 0;
}

/** ISO weekday in Europe/Madrid: 1 = lunes ... 7 = domingo (matches product.compulsoryDays). */
export function madridIsoWeekday(at = new Date()): number {
  const d = madridWeekday(at);
  return d === 0 ? 7 : d;
}

/** Compulsory on that ISO weekday; otherwise optional (it can be counted but is not required). */
export function isCompulsoryOn(product: StockProduct, isoWeekday: number): boolean {
  return (product.compulsoryDays || []).map(Number).includes(isoWeekday);
}

/** Every active product appears in every count, in walk order. */
export function productsInCount(products: StockProduct[]): StockProduct[] {
  return products.slice().sort((a, b) => {
    const ao = a.countOrder ?? 0;
    const bo = b.countOrder ?? 0;
    if (ao !== bo) return ao - bo;
    return a.name.localeCompare(b.name, 'es');
  });
}

export function parseQty(raw: string): number | null {
  const n = Number(String(raw).trim().replace(',', '.'));
  if (!Number.isFinite(n) || n < 0) return null;
  return Math.round(n * 1000) / 1000;
}

/** "Harina de fuerza, de 2 a 4 kg" (no arrows: plain words). */
export function correctionText(name: string, from: number, to: number, unit?: string | null) {
  return `${name}, de ${fmtQty(from)} a ${fmtQty(to)}${unit ? `\u00A0${unit}` : ''}`;
}

/** Format a quantity for UI (es-ES). Pair with `tabular-nums` + nbsp before unit at call sites. */
export function fmtQty(n: number) {
  return new Intl.NumberFormat('es-ES', { maximumFractionDigits: 3 }).format(n);
}

/** Step of + and − for a unit: 1 or 0.5 (Ajustes, Unidades y familias). Anything else counts as 1. */
export function countStepOf(product: Pick<StockProduct, 'unitCountStep'>): number {
  return product.unitCountStep === 0.5 ? 0.5 : 1;
}

/**
 * + and − snap to the step: + gives the next multiple above the value, − the one below.
 * An empty field counts as 0. Never below 0. Examples with step 0.5: 0.2 + gives 0.5,
 * 0.2 − gives 0, 1.5 + gives 2.
 */
export function stepQty(value: number | null, step: number, direction: 1 | -1): number {
  // Work in thousandths so 0.1 + 0.2 style float noise never shifts a multiple.
  const v = Math.round(Math.max(0, value ?? 0) * 1000);
  const s = Math.round(step * 1000);
  if (s <= 0) return value ?? 0;
  const next = direction === 1 ? (Math.floor(v / s) + 1) * s : (Math.ceil(v / s) - 1) * s;
  return Math.max(0, next) / 1000;
}

export const ONE_DECIMAL_MESSAGE = 'Usa como mucho un decimal';

/**
 * Typed counts: any non-negative number with at most one decimal, with a decimal comma or point.
 * Returns the value, or the inline message to show (and nothing is saved).
 */
export function parseCountInput(raw: string): { value: number } | { error: string } {
  const t = String(raw).trim();
  if (t === '') return { error: 'Introduce un número' };
  if (t.includes('-')) return { error: 'Introduce un número positivo' };
  if (/^\d+[.,]\d{2,}$/.test(t)) return { error: ONE_DECIMAL_MESSAGE };
  if (!/^(\d+([.,]\d)?|[.,]\d)$/.test(t)) return { error: 'Introduce un número positivo' };
  return { value: Math.round(Number(t.replace(',', '.')) * 10) / 10 };
}

/** Value for the input field after + or −: decimal comma, no trailing zeros ("0,5", "2"). */
export function draftFromQty(n: number): string {
  // No thousands separator: "1.000" would read back as one with three decimals.
  return new Intl.NumberFormat('es-ES', { maximumFractionDigits: 3, useGrouping: false }).format(n);
}
