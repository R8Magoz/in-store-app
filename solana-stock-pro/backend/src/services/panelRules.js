/**
 * Panel rules, as pure functions (no database): next delivery per supplier, daily use from
 * the counts, the suggested quantity, Recepción, Tendencias, the Calendario de pedidos and the
 * "Conteo sin enviar" warning. All days are Europe/Madrid calendar days "YYYY-MM-DD".
 */
import { stockStatus } from './stockLevel.js';
import {
  isoWeekdayOfDayKey,
  madridDayKey,
  madridWallTimeToUtc,
  lastSlotForDay,
} from './dailyEmailSchedule.js';

export const RESERVE = 0.15;
export const USE_WINDOW_DAYS = 28;
export const MIN_USABLE_INTERVALS = 5;
export const MIN_SAME_WEEKDAY = 3;
export const STUCK_AFTER_MINUTES = 120;
export const TREND_MIN_DAYS = 14;
export const TREND_STABLE = 0.05;
export const TREND_HIGHLIGHT = 0.15;
/** Tendencias shows a product when its use changed by this much or more ("Ver todos" shows the rest). */
export const TREND_SHOWN = 0.1;

/* ------------------------------------------------------------------ days */

export function addDays(dayKey, n) {
  const [y, m, d] = dayKey.split('-').map(Number);
  return new Date(Date.UTC(y, m - 1, d + n, 12)).toISOString().slice(0, 10);
}

export function dayDiff(fromDay, toDay) {
  const a = Date.parse(`${fromDay}T12:00:00Z`);
  const b = Date.parse(`${toDay}T12:00:00Z`);
  return Math.round((b - a) / 86400000);
}

export function median(values) {
  if (!values.length) return null;
  const s = [...values].sort((a, b) => a - b);
  const mid = Math.floor(s.length / 2);
  return s.length % 2 ? s[mid] : (s[mid - 1] + s[mid]) / 2;
}

/* ------------------------------------------------------------------ suppliers */

/**
 * The next delivery that can still be ordered at `now`.
 * @param {{ deliveryDays: number[], leadDays: number, cutoffTime: string }} supplier
 * @returns {{ deliveryDate: string, orderDay: string, deadline: Date } | null} null without delivery days
 */
export function nextDelivery(supplier, now) {
  const days = (supplier.deliveryDays || []).map(Number);
  if (!days.length) return null;
  const lead = Number(supplier.leadDays ?? 1);
  const cutoff = String(supplier.cutoffTime || '12:00').slice(0, 5);
  const today = madridDayKey(now);
  for (let i = 0; i <= 21; i += 1) {
    const deliveryDate = addDays(today, i);
    if (!days.includes(isoWeekdayOfDayKey(deliveryDate))) continue;
    const orderDay = addDays(deliveryDate, -lead);
    const deadline = madridWallTimeToUtc(orderDay, cutoff);
    if (new Date(now).getTime() <= deadline.getTime()) return { deliveryDate, orderDay, deadline };
  }
  return null;
}

/** The delivery day after `deliveryDate` (no deadline check). */
export function deliveryAfter(supplier, deliveryDate) {
  const days = (supplier.deliveryDays || []).map(Number);
  if (!days.length) return null;
  for (let i = 1; i <= 7; i += 1) {
    const d = addDays(deliveryDate, i);
    if (days.includes(isoWeekdayOfDayKey(d))) return d;
  }
  return null;
}

/** Delivery date stored with "Hecho": the next delivery, or today plus Antelación without days. */
export function hechoDeliveryDate(supplier, now) {
  const next = nextDelivery(supplier, now);
  if (next) return next.deliveryDate;
  return addDays(madridDayKey(now), Number(supplier.leadDays ?? 1));
}

/* ------------------------------------------------------------------ daily use */

/**
 * One point per day for daily use: the day's night count, or its only (last) count. With two
 * counts a day the midday count feeds statuses, Recepción and the latest stock, never use per
 * day, so a two-count day gives the same daily use as that day with only its night count.
 * @param {{ day: string, qty: number, turno?: string|null }[]} series oldest first
 */
export function dayEndSeries(series) {
  const byDay = new Map();
  for (const pt of series) {
    const kept = byDay.get(pt.day);
    // The night count wins; otherwise the later count of the day.
    if (!kept || pt.turno === 'noche' || kept.turno !== 'noche') byDay.set(pt.day, pt);
  }
  return [...byDay.values()];
}

/**
 * Consecutive count pairs of one product.
 * @param {{ day: string, qty: number }[]} series one entry per sent count that saved the product, oldest first
 * @param {string[]} hechoDates expected delivery dates of "Hecho" orders for the product's supplier
 * @returns {{ fromDay, toDay, days, use, perDay, skipped: null|'subida'|'hecho'|'mismo_dia' }[]}
 */
export function useIntervals(series, hechoDates = []) {
  const out = [];
  for (let i = 1; i < series.length; i += 1) {
    const a = series[i - 1];
    const b = series[i];
    const days = dayDiff(a.day, b.day);
    const use = Number(a.qty) - Number(b.qty);
    let skipped = null;
    if (days <= 0) skipped = 'mismo_dia';
    else if (use < 0) skipped = 'subida';
    else if (hechoDates.some((h) => h > a.day && h <= b.day)) skipped = 'hecho';
    out.push({ fromDay: a.day, toDay: b.day, days, use, perDay: days > 0 ? use / days : null, skipped });
  }
  return out;
}

/**
 * Uso al día over the last 28 days: the median per day of the usable intervals, and the
 * median per weekday where at least 3 one-day intervals of that weekday are usable.
 * @returns {{ overall: number, byWeekday: Record<number, number>, intervals: number } | null}
 *   null with fewer than 5 usable intervals
 */
export function dailyUse(intervals, lastDay) {
  const since = addDays(lastDay, -USE_WINDOW_DAYS);
  const usable = intervals.filter((iv) => !iv.skipped && iv.toDay > since && iv.toDay <= lastDay);
  if (usable.length < MIN_USABLE_INTERVALS) return null;
  const byWd = {};
  for (const iv of usable) {
    if (iv.days !== 1) continue;
    const wd = isoWeekdayOfDayKey(iv.toDay);
    (byWd[wd] ||= []).push(iv.perDay);
  }
  const byWeekday = {};
  for (const [wd, list] of Object.entries(byWd)) {
    if (list.length >= MIN_SAME_WEEKDAY) byWeekday[wd] = median(list);
  }
  return { overall: median(usable.map((iv) => iv.perDay)), byWeekday, intervals: usable.length };
}

/** Expected use over the days after `fromDay` up to and including `toDay`. */
export function useOverDays(daily, fromDay, toDay) {
  let total = 0;
  const n = Math.max(1, dayDiff(fromDay, toDay));
  for (let i = 1; i <= n; i += 1) {
    const wd = isoWeekdayOfDayKey(addDays(fromDay, i));
    total += daily.byWeekday[wd] ?? daily.overall;
  }
  return { total, days: n };
}

/* ------------------------------------------------------------------ suggestion */

/**
 * Suggested order in purchase packs.
 * need = use until the delivery after next + 15 % reserve, minus stock; never below what
 * reaches the minimum, never above what would pass the maximum; rounded up to the purchase
 * multiple, or down when rounding up would pass the maximum. Null when nothing to order.
 * @param {{ stock: number, min: number, max: number|null, useNeeded: number|null,
 *           conversion?: number, multiple?: number }} p
 * @returns {{ packs: number, baseQty: number } | null}
 */
export function suggestQuantity({ stock, min, max = null, useNeeded = null, conversion = 1, multiple = 1 }) {
  const s = Number(stock) || 0;
  const minimum = Number(min) || 0;
  const floorNeed = minimum > 0 ? minimum - s : 0;
  let need = useNeeded != null ? useNeeded * (1 + RESERVE) - s : floorNeed;
  need = Math.max(need, floorNeed);
  const cap = max != null && Number.isFinite(Number(max)) ? Number(max) - s : Infinity;
  need = Math.min(need, cap);
  if (!(need > 1e-9)) return null;
  const conv = Math.max(Number.EPSILON, Number(conversion) || 1);
  const mult = Math.max(Number.EPSILON, Number(multiple) || 1);
  let packs = Math.ceil(need / conv / mult - 1e-9) * mult;
  if (packs * conv > cap + 1e-9) {
    packs = Math.floor(cap / conv / mult + 1e-9) * mult;
  }
  packs = Math.round(packs * 1000) / 1000;
  if (!(packs > 0)) return null;
  return { packs, baseQty: packs * conv };
}

/* ------------------------------------------------------------------ statuses */

/** Severity order inside a status: furthest below, closest to the minimum, furthest above. */
export function severityKey(status, stock, min, max) {
  const q = Number(stock) || 0;
  if (status === 'en_rotura') return min > 0 ? q / min : 0;
  if (status === 'casi_minimo') return min > 0 ? (q - min) / min : 0;
  if (status === 'encima_maximo') return max > 0 ? -(q - max) / max : 0;
  return 0;
}

const STATUS_RANK = { en_rotura: 0, casi_minimo: 1, encima_maximo: 2, ok: 3 };

export function compareBySeverity(a, b) {
  const r = STATUS_RANK[a.status] - STATUS_RANK[b.status];
  if (r) return r;
  const k = severityKey(a.status, a.stock, a.min, a.max) - severityKey(b.status, b.stock, b.min, b.max);
  if (Math.abs(k) > 1e-12) return k;
  return String(a.name).localeCompare(String(b.name), 'es');
}

/**
 * How long a product has been in its current status.
 * @param {{ day: string, qty: number }[]} series oldest first
 * @returns {{ count: number, sinceDay: string } | null}
 */
export function statusStreak(series, min, max) {
  if (!series.length) return null;
  const current = stockStatus(series[series.length - 1].qty, min, max);
  let count = 0;
  let sinceDay = series[series.length - 1].day;
  for (let i = series.length - 1; i >= 0; i -= 1) {
    if (stockStatus(series[i].qty, min, max) !== current) break;
    count += 1;
    sinceDay = series[i].day;
  }
  return { count, sinceDay };
}

/* ------------------------------------------------------------------ Recepción */

/**
 * Recepción for the last `days` days (today included): one row per expected delivery, plus one
 * per stock rise on a day when none of the product's suppliers was expected.
 *
 * - Expected delivery: a supplier with products whose Días de reparto include the day's weekday,
 *   or one with a Hecho for that delivery date. At most one per supplier and day.
 * - Counts compared: day-end to day-end, the last sent count of each day (night, or the only one;
 *   a midday count while the night one is not sent yet). Each count day C is compared with the
 *   previous count day P; a rise between them belongs to a delivery expected in (P, C], so a day
 *   with no count is seen on the next one (still dated by its delivery day). A day with no count
 *   yet (today before the count) has no rows.
 * - Only products saved in both counts take part (an unsaved optional product is not a zero).
 * - A rising product goes to the first of its suppliers (preferred first) expected in (P, C], to
 *   that supplier's latest expected day there; otherwise to "Subida sin entrega prevista" under its
 *   preferred supplier, dated C.
 * - States: llego (Hecho and a rise), sin_pedido (a rise, no Hecho), no_ha_llegado (Hecho, nothing
 *   rose), sin_entrega (a rise with no delivery expected). An expected delivery with no Hecho and
 *   no rise has no row, nor one where none of the supplier's products was saved in both counts.
 * - Only net change is visible: a small delivery used up before the count looks like nothing came.
 *
 * @param {{ productId, name, unit, supplierIds: string[], series: { day, qty }[] }[]} products
 *   `supplierIds`: every supplier linked to the product, the preferred one first
 * @param {{ id, deliveryDays: number[] }[]} suppliers
 * @param {{ id, supplierId, doneByName, doneAt, deliveryDate }[]} hechos
 * @param {string[]} countDays days with a sent count
 * @returns {{ day, supplierId: string|null, kind: 'llego'|'sin_pedido'|'no_ha_llegado'|'sin_entrega', rises: { productId, name, unit, delta, from, to }[], hecho: object|null }[]}
 */
export function receptionRows(products, suppliers, hechos, countDays, todayKey, days = 7) {
  const first = addDays(todayKey, -(days - 1));
  const counts = [...new Set(countDays)].sort();
  // The last value of each product on each count day.
  const dayEnd = new Map();
  for (const p of products) {
    const m = new Map();
    for (const pt of p.series) m.set(pt.day, Number(pt.qty));
    dayEnd.set(p.productId, m);
  }
  const withProducts = new Set(products.flatMap((p) => p.supplierIds));
  const deliveryDays = new Map(suppliers.map((s) => [s.id, s.deliveryDays || []]));

  /** Suppliers expected on a day: by weekday (with products) or by a Hecho for that date. */
  function expectedOn(day) {
    const out = new Set();
    for (const id of withProducts) {
      if ((deliveryDays.get(id) || []).includes(isoWeekdayOfDayKey(day))) out.add(id);
    }
    for (const h of hechos) if (h.deliveryDate === day) out.add(h.supplierId);
    return out;
  }

  const deliveries = new Map(); // `${day}|${supplierId}` -> row
  const unexpected = new Map(); // `${day}|${supplierId}` -> row
  for (let i = 1; i < counts.length; i += 1) {
    const prev = counts[i - 1];
    const cur = counts[i];
    if (cur < first || cur > todayKey) continue;
    // Expected deliveries in (prev, cur], inside the window; per supplier its latest day there.
    const latest = new Map();
    const inPair = [];
    for (let d = addDays(prev, 1); d <= cur; d = addDays(d, 1)) {
      if (d < first) continue;
      for (const id of expectedOn(d)) {
        latest.set(id, d);
        const key = `${d}|${id}`;
        inPair.push(key);
        if (!deliveries.has(key)) {
          const hecho = hechos
            .filter((h) => h.supplierId === id && h.deliveryDate === d)
            .sort((a, b) => String(b.doneAt).localeCompare(String(a.doneAt)))[0] || null;
          deliveries.set(key, { day: d, supplierId: id, rises: [], hecho, seen: false });
        }
      }
    }
    const seen = new Set();
    for (const p of products) {
      const m = dayEnd.get(p.productId);
      if (!m.has(prev) || !m.has(cur)) continue;
      // Saved in both counts: each of its suppliers had something to compare.
      for (const id of p.supplierIds) seen.add(id);
      const from = m.get(prev);
      const to = m.get(cur);
      const delta = to - from;
      if (!(delta > 1e-9)) continue;
      const rise = { productId: p.productId, name: p.name, unit: p.unit, delta, from, to };
      const supplierId = p.supplierIds.find((id) => latest.has(id));
      if (supplierId) {
        deliveries.get(`${latest.get(supplierId)}|${supplierId}`).rises.push(rise);
      } else {
        const owner = p.supplierIds[0] || null;
        const key = `${cur}|${owner || ''}`;
        if (!unexpected.has(key)) unexpected.set(key, { day: cur, supplierId: owner, kind: 'sin_entrega', rises: [], hecho: null });
        unexpected.get(key).rises.push(rise);
      }
    }
    for (const key of inPair) {
      const r = deliveries.get(key);
      if (seen.has(r.supplierId)) r.seen = true;
    }
  }

  const rows = [];
  for (const r of deliveries.values()) {
    if (!r.seen) continue;
    const kind = r.rises.length ? (r.hecho ? 'llego' : 'sin_pedido') : r.hecho ? 'no_ha_llegado' : null;
    if (!kind) continue;
    rows.push({ day: r.day, supplierId: r.supplierId, kind, rises: r.rises, hecho: r.hecho });
  }
  rows.push(...unexpected.values());
  for (const r of rows) r.rises.sort((x, y) => y.delta - x.delta || x.name.localeCompare(y.name, 'es'));
  rows.sort((x, y) => y.day.localeCompare(x.day));
  return rows;
}

/* ------------------------------------------------------------------ Tendencias */

/**
 * Use per 7 days in rolling, complete 7-day periods ending on `lastDay`. Antes (`before4w`) is
 * the average of the 4 weeks before the last 7 days (days 8 to 35 back), so the last 7 days are
 * never part of what they are compared with; Cambio is the last 7 days against it.
 * @returns {{ last7, prev7, before4w, change, usableDays } | null} null with under 14 usable days before the last 7
 */
export function usageTrend(intervals, lastDay) {
  const usable = intervals.filter((iv) => !iv.skipped);
  const period = (from, to) => {
    let use = 0;
    let days = 0;
    for (const iv of usable) {
      if (iv.toDay > from && iv.toDay <= to) {
        use += iv.use;
        days += iv.days;
      }
    }
    return days > 0 ? { perWeek: (use / days) * 7, days } : { perWeek: null, days: 0 };
  };
  const before = period(addDays(lastDay, -35), addDays(lastDay, -7));
  if (before.days < TREND_MIN_DAYS) return null;
  const p1 = period(addDays(lastDay, -7), lastDay);
  const p2 = period(addDays(lastDay, -14), addDays(lastDay, -7));
  const change = p1.perWeek != null && before.perWeek > 0 ? (p1.perWeek - before.perWeek) / before.perWeek : null;
  return { last7: p1.perWeek, prev7: p2.perWeek, before4w: before.perWeek, change, usableDays: before.days };
}

export function trendLabel(change) {
  if (change == null) return { text: 'Sin dato', highlight: false };
  if (Math.abs(change) <= TREND_STABLE) return { text: 'Estable', highlight: false };
  const pct = Math.round(Math.abs(change) * 100);
  return { text: `${change > 0 ? 'Sube' : 'Baja'} ${pct} %`, highlight: Math.abs(change) > TREND_HIGHLIGHT };
}

/* ------------------------------------------------------------------ Tendencias charts */

/** Window of the two Tendencias charts: the last 4 weeks up to the last count day. */
export const CHART_WINDOW_DAYS = 28;

/**
 * "Productos más veces en rotura": of the product's day-end counts in the window, how many were
 * below the minimum.
 * @param {{ day: string, qty: number }[]} dayEnd one value per counted day, oldest first
 * @returns {{ days: number, total: number }}
 */
export function roturaDays(dayEnd, min, max, lastDay, windowDays = CHART_WINDOW_DAYS) {
  const since = addDays(lastDay, -windowDays);
  let days = 0;
  let total = 0;
  for (const pt of dayEnd) {
    if (pt.day <= since || pt.day > lastDay) continue;
    total += 1;
    if (stockStatus(pt.qty, min, max) === 'en_rotura') days += 1;
  }
  return { days, total };
}

/**
 * "Uso por día de la semana": the average use per ISO weekday (1 = lunes) from one-day usable
 * intervals in the window, and the total use (to pick the top products).
 * @returns {{ total: number, byWeekday: (number|null)[] }} byWeekday[0] is lunes; null without data
 */
export function weekdayAverages(intervals, lastDay, windowDays = CHART_WINDOW_DAYS) {
  const since = addDays(lastDay, -windowDays);
  const lists = [[], [], [], [], [], [], []];
  let total = 0;
  for (const iv of intervals) {
    if (iv.skipped || iv.toDay <= since || iv.toDay > lastDay) continue;
    total += iv.use;
    if (iv.days === 1) lists[isoWeekdayOfDayKey(iv.toDay) - 1].push(iv.use);
  }
  return { total, byWeekday: lists.map((l) => (l.length ? l.reduce((a, b) => a + b, 0) / l.length : null)) };
}

/** A weekday stands out at 15 % or more above the product's weekly average. */
export const WEEKDAY_PEAK_MIN = 0.15;

/**
 * How much the weekday matters for one product: the busiest day against the weekly average
 * (the mean of the weekdays with data). `score` = (busiest − average) / average ranks the
 * products; `peakIndex` is the busiest day only when it is at least 15 % above the average and
 * no other day ties with it (compared as shown, one decimal); otherwise null.
 * @param {(number|null)[]} values index 0 = lunes
 * @returns {{ score: number, peakIndex: number | null }}
 */
export function weekdayPeak(values) {
  const known = values.filter((v) => v != null);
  if (!known.length) return { score: 0, peakIndex: null };
  const avg = known.reduce((a, b) => a + b, 0) / known.length;
  const shown = (v) => Math.round(v * 10) / 10;
  const peak = Math.max(...known);
  const score = avg > 0 ? (peak - avg) / avg : 0;
  const ties = known.filter((v) => shown(v) === shown(peak)).length;
  const peakIndex = ties === 1 && score >= WEEKDAY_PEAK_MIN - 1e-9 ? values.indexOf(peak) : null;
  return { score, peakIndex };
}

/* ------------------------------------------------------------------ Calendario */

/** First day of the Calendario de pedidos: today when it is Monday, otherwise next Monday. */
export function calendarWeekStart(todayKey) {
  const wd = isoWeekdayOfDayKey(todayKey);
  return wd === 1 ? todayKey : addDays(todayKey, 8 - wd);
}

/**
 * Calendario de pedidos for one week (Monday to Sunday): per supplier with Días de reparto,
 * each day has "Entrega" on a delivery day and "Pedir HH:MM" on the order day of a delivery
 * (delivery day minus Antelación, before the Hora límite). Suppliers without Días de reparto
 * are only counted.
 * @param {{ id, name, deliveryDays: number[], leadDays: number, cutoffTime: string }[]} suppliers
 * @returns {{ days: string[], rows: { supplierId, name, supplier, cells: { day, entrega: boolean, pedir: string|null }[] }[], sinDias: number }}
 */
export function orderCalendar(suppliers, weekStart) {
  const days = Array.from({ length: 7 }, (_, i) => addDays(weekStart, i));
  const rows = [];
  let sinDias = 0;
  for (const s of suppliers) {
    const delivery = (s.deliveryDays || []).map(Number);
    if (!delivery.length) {
      sinDias += 1;
      continue;
    }
    const lead = Math.max(0, Number(s.leadDays ?? 1));
    const cutoff = String(s.cutoffTime || '12:00').slice(0, 5);
    const cells = days.map((day) => ({ day, entrega: delivery.includes(isoWeekdayOfDayKey(day)), pedir: null }));
    // Deliveries up to Antelación days after the week can still be ordered inside it.
    for (let i = 0; i < 7 + lead; i += 1) {
      const deliveryDay = addDays(weekStart, i);
      if (!delivery.includes(isoWeekdayOfDayKey(deliveryDay))) continue;
      const idx = dayDiff(weekStart, addDays(deliveryDay, -lead));
      if (idx >= 0 && idx < 7) cells[idx].pedir = cutoff;
    }
    rows.push({ supplierId: s.id, name: s.name, supplier: s, cells });
  }
  rows.sort((a, b) => a.name.localeCompare(b.name, 'es'));
  return { days, rows, sinDias };
}

/* ------------------------------------------------------------------ warning */

/**
 * "Conteo sin enviar": an open count started on an earlier day, open for more than 2 hours,
 * or still open at that day's last email time.
 * @param {{ startedAt } | null} open
 * @param {{ enabled: boolean, slots: Record<string, string[]> }} emailSettings
 * @returns {{ reason: 'otro_dia'|'dos_horas'|'hora_email', minutesOpen: number } | null}
 */
export function stuckCountWarning(open, now, emailSettings) {
  if (!open) return null;
  const nowMs = new Date(now).getTime();
  const started = new Date(open.startedAt);
  const minutesOpen = Math.max(0, Math.floor((nowMs - started.getTime()) / 60000));
  const today = madridDayKey(now);
  if (madridDayKey(started) < today) return { reason: 'otro_dia', minutesOpen };
  if (minutesOpen > STUCK_AFTER_MINUTES) return { reason: 'dos_horas', minutesOpen };
  if (emailSettings?.enabled) {
    // The day's last send time (the one that would send "no se ha enviado el conteo").
    const at = lastSlotForDay(emailSettings.slots, today);
    if (at && nowMs >= at.getTime()) return { reason: 'hora_email', minutesOpen };
  }
  return null;
}
