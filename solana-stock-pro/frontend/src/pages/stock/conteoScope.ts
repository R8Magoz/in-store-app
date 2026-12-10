import type { StockProduct } from '../../api/client';

/** Madrid weekday 0=Sun … 6=Sat — matches products.count_weekday. */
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

export function isProductDueToday(product: StockProduct, weekday = madridWeekday()): boolean {
  const freq = product.countFrequency === 'weekly' ? 'weekly' : 'daily';
  if (freq === 'daily') return true;
  return Number(product.countWeekday) === weekday;
}

export function productsDueToday(products: StockProduct[]): StockProduct[] {
  return productsDueOn(products, madridWeekday());
}

/**
 * Products due on a given Madrid weekday. A count session uses its own start day
 * (`madridWeekday(new Date(session.startedAt))`), not today.
 */
export function productsDueOn(products: StockProduct[], weekday: number): StockProduct[] {
  return products
    .filter((p) => isProductDueToday(p, weekday))
    .slice()
    .sort((a, b) => {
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
