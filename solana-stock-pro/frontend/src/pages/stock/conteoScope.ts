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
