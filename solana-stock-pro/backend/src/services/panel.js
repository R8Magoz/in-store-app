/**
 * The admin Panel: everything is computed from the sent counts, the product and supplier
 * settings and the "Hecho" records. Rules live in panelRules.js, wording in panelText.js.
 * The daily email reuses buildSupplierOrders, so both show the same suggestion.
 */
import { pool } from '../db.js';
import { STOCK_STATUS_LABELS, isValorInusual, stockStatus } from './stockLevel.js';
import { madridDayKey } from './dailyEmailSchedule.js';
import { loadDailyEmailSettings } from './countEmails.js';
import { TURNO_LABEL } from './turnos.js';
import {
  TREND_SHOWN,
  addDays,
  calendarWeekStart,
  dayEndSeries,
  compareBySeverity,
  dailyUse,
  deliveryAfter,
  nextDelivery,
  orderCalendar,
  receptionRows,
  roturaDays,
  weekdayAverages,
  weekdayPeak,
  stuckCountWarning,
  suggestQuantity,
  trendLabel,
  useIntervals,
  useOverDays,
  usageTrend,
} from './panelRules.js';
import {
  countedOnLine,
  dayLabel,
  dayLabelCap,
  deadlineLine,
  deadlineShort,
  fmtNum,
  fmtUse,
  formatPurchase,
  conditionsLine,
  hechoMarkedLine,
  lastHechoShort,
  weekdayRuleLine,
  howToOrderLine,
  reglasLine,
  lastHechoLine,
  madridDay,
  madridTime,
  purchaseUnit,
  recepcionEstado,
  shortDayLabel,
  weekdayLong,
  weekdayShort,
  withUnit,
} from './panelText.js';

const HISTORY_DAYS = 70;
const REGISTRO_PAGE_DAYS = 14;
const ALL_DAYS = [1, 2, 3, 4, 5, 6, 7];

function mapSupplier(r) {
  return {
    id: r.id,
    name: r.name,
    deliveryDays: (r.delivery_days || []).map(Number),
    leadDays: r.lead_days == null ? 1 : Number(r.lead_days),
    cutoffTime: String(r.cutoff_time || '12:00').slice(0, 5),
    orderMethod: r.order_method || null,
    orderContact: r.order_contact || null,
    minOrder: r.min_order || null,
    minOrderEur: r.min_order_eur == null ? null : Number(r.min_order_eur),
  };
}

/** Sent counts, their saved lines, products, suppliers and Hecho records. */
export async function loadPanelData(now, client = pool) {
  const since = new Date(new Date(now).getTime() - HISTORY_DAYS * 86400000).toISOString();
  const { rows: sessions } = await client.query(
    `SELECT id, started_at, counted_by_name, revision, turno,
            COALESCE(first_submitted_at, submitted_at) AS sent_at, submitted_at
     FROM count_sessions
     WHERE status = 'cerrado' AND submitted_at IS NOT NULL
       AND COALESCE(first_submitted_at, submitted_at) >= $1
       AND COALESCE(first_submitted_at, submitted_at) <= $2
     ORDER BY COALESCE(first_submitted_at, submitted_at) ASC`,
    [since, new Date(now).toISOString()],
  );
  const ids = sessions.map((s) => s.id);
  const { rows: lines } = ids.length
    ? await client.query(
        `SELECT session_id, product_id, counted_qty::float8 AS qty
         FROM count_lines WHERE reviewed = TRUE AND session_id = ANY($1::uuid[])`,
        [ids],
      )
    : { rows: [] };
  const { rows: products } = await client.query(
    `SELECT p.id, p.name, p.min_stock::float8 AS min_stock, p.max_stock::float8 AS max_stock,
            p.compulsory_days, u.abrev AS unit,
            pref.supplier_id, pref.purchase_format,
            pref.conversion_to_base::float8 AS conversion, pref.purchase_multiple::float8 AS multiple
     FROM products p
     LEFT JOIN units u ON u.id = p.unit_base_id
     LEFT JOIN LATERAL (
       SELECT ps.supplier_id, ps.purchase_format, ps.conversion_to_base, ps.purchase_multiple
       FROM product_suppliers ps
       JOIN suppliers s ON s.id = ps.supplier_id AND s.is_active = TRUE
       WHERE ps.product_id = p.id AND ps.is_preferred = TRUE
       ORDER BY ps.updated_at DESC NULLS LAST
       LIMIT 1
     ) pref ON TRUE
     WHERE p.is_active = TRUE
     ORDER BY p.name ASC`,
  );
  const { rows: suppliers } = await client.query(
    `SELECT id, name, delivery_days, lead_days, cutoff_time::text AS cutoff_time,
            order_method, order_contact, min_order, min_order_eur
     FROM suppliers WHERE is_active = TRUE ORDER BY name ASC`,
  );
  const { rows: hechos } = await client.query(
    `SELECT id, supplier_id, done_by_name, done_at, to_char(delivery_date, 'YYYY-MM-DD') AS delivery_date
     FROM supplier_orders_done WHERE done_at >= $1 ORDER BY done_at ASC`,
    [since],
  );

  const sessionList = sessions.map((s) => ({
    id: s.id,
    day: madridDayKey(s.started_at),
    sentAt: s.sent_at,
    submittedAt: s.submitted_at,
    by: s.counted_by_name || 'Sin nombre',
    revision: Number(s.revision) || 1,
    turno: s.turno || null,
  }));
  const order = new Map(sessionList.map((s, i) => [s.id, i]));
  const seriesByProduct = new Map();
  for (const l of lines) {
    const idx = order.get(l.session_id);
    if (idx == null) continue;
    if (!seriesByProduct.has(l.product_id)) seriesByProduct.set(l.product_id, []);
    seriesByProduct
      .get(l.product_id)
      .push({ idx, day: sessionList[idx].day, qty: Number(l.qty), sessionId: l.session_id, turno: sessionList[idx].turno });
  }
  for (const list of seriesByProduct.values()) list.sort((a, b) => a.idx - b.idx);

  return {
    sessions: sessionList,
    seriesByProduct,
    products: products.map((p) => ({
      id: p.id,
      name: p.name,
      min: Number(p.min_stock) || 0,
      max: p.max_stock == null ? null : Number(p.max_stock),
      unit: p.unit || '',
      compulsoryDays: (p.compulsory_days || []).map(Number),
      supplierId: p.supplier_id || null,
      purchaseFormat: p.purchase_format || null,
      conversion: p.conversion || 1,
      multiple: p.multiple || 1,
    })),
    suppliers: suppliers.map(mapSupplier),
    hechos: hechos.map((h) => ({
      id: h.id,
      supplierId: h.supplier_id,
      doneByName: h.done_by_name,
      doneAt: new Date(h.done_at).toISOString(),
      deliveryDate: h.delivery_date,
    })),
  };
}

/** Counted on some days only (compulsory on 1 to 6 weekdays). */
function isWeekly(p) {
  return p.compulsoryDays.length > 0 && p.compulsoryDays.length < 7;
}

function isDaily(p) {
  return ALL_DAYS.every((d) => p.compulsoryDays.includes(d));
}

/**
 * Suggested order per supplier, shared by the Panel and the daily email.
 * @returns {{ pending: object[], done: object[], idle: object[], sinDias: number, sinProveedor: { enRotura: number } }}
 *   `idle`: suppliers with products and Días de reparto and nothing to order; `sinDias`: how many
 *   suppliers with products have no Días de reparto and nothing to order.
 */
export function buildSupplierOrders(data, now) {
  const today = madridDayKey(now);
  const lastHecho = new Map();
  const activeHecho = new Map();
  const hechoDates = new Map();
  for (const h of data.hechos) {
    lastHecho.set(h.supplierId, h);
    if (h.deliveryDate >= today) activeHecho.set(h.supplierId, h);
    if (!hechoDates.has(h.supplierId)) hechoDates.set(h.supplierId, []);
    hechoDates.get(h.supplierId).push(h.deliveryDate);
  }
  const productsBySupplier = new Map();
  let sinProveedorRotura = 0;
  for (const p of data.products) {
    const series = data.seriesByProduct.get(p.id) || [];
    if (!p.supplierId) {
      const last = series[series.length - 1];
      if (last && stockStatus(last.qty, p.min, p.max) === 'en_rotura') sinProveedorRotura += 1;
      continue;
    }
    if (!productsBySupplier.has(p.supplierId)) productsBySupplier.set(p.supplierId, []);
    productsBySupplier.get(p.supplierId).push(p);
  }

  const pending = [];
  const done = [];
  const idle = [];
  let sinDias = 0;
  for (const s of data.suppliers) {
    const prods = productsBySupplier.get(s.id);
    if (!prods?.length) continue;
    const next = nextDelivery(s, now);
    const base = {
      supplierId: s.id,
      name: s.name,
      lastHecho: lastHecho.get(s.id) || null,
      lastHechoText: lastHechoLine(lastHecho.get(s.id)),
      lastHechoEmail: lastHechoLine(lastHecho.get(s.id), { email: true }),
      deadline: next ? next.deadline.toISOString() : null,
      deadlineText: deadlineLine(next),
      deadlineShort: deadlineShort(next),
      deliveryText: next ? `entrega el ${dayLabel(next.deliveryDate)}` : null,
      howText: howToOrderLine(s),
      // Control de stock: the header's right side, the weekday rule and the conditions beside it.
      lastHechoShort: lastHechoShort(lastHecho.get(s.id)),
      ruleText: weekdayRuleLine(s),
      conditionsText: conditionsLine(s),
    };
    const active = activeHecho.get(s.id);
    if (active) {
      done.push({ ...base, hecho: { ...active, text: hechoMarkedLine(active) }, canUndo: active.deliveryDate >= today });
      continue;
    }
    const rows = [];
    for (const p of prods) {
      const series = data.seriesByProduct.get(p.id) || [];
      const last = series[series.length - 1];
      if (!last) continue;
      const stock = last.qty;
      const weekly = isWeekly(p);
      let daily = null;
      let useNeeded = null;
      let usePerDay = null;
      if (!weekly) {
        // Use per day between each day's last count (option A); the stock is the latest count.
        daily = dailyUse(useIntervals(dayEndSeries(series), hechoDates.get(s.id) || []), last.day);
        if (daily && next) {
          const after = deliveryAfter(s, next.deliveryDate) || next.deliveryDate;
          const span = useOverDays(daily, last.day, addDays(after, -1));
          useNeeded = span.total;
          usePerDay = span.total / span.days;
        } else if (daily) {
          usePerDay = daily.overall;
        }
      }
      const sug = suggestQuantity({
        stock,
        min: p.min,
        max: p.max,
        useNeeded,
        conversion: p.conversion,
        multiple: p.multiple,
      });
      if (!sug) continue;
      const status = stockStatus(stock, p.min, p.max);
      rows.push({
        productId: p.id,
        name: p.name,
        status,
        stock,
        min: p.min,
        max: p.max,
        stockText: withUnit(stock, p.unit),
        minText: p.min > 0 ? withUnit(p.min, p.unit) : 'Sin dato',
        usePerDayText: usePerDay != null ? `${fmtUse(usePerDay)}${p.unit ? ` ${p.unit}` : ''}` : null,
        countedOn: weekly ? countedOnLine(p.compulsoryDays) : null,
        packs: sug.packs,
        sugeridoText: formatPurchase(sug.packs, p.purchaseFormat, p.unit),
        unitText: purchaseUnit(sug.packs, p.purchaseFormat, p.unit),
      });
    }
    rows.sort(compareBySeverity);
    if (rows.length) {
      pending.push({ ...base, rows });
    } else if (!s.deliveryDays.length) {
      // Folded into one line under Próximos pedidos.
      sinDias += 1;
    } else {
      idle.push({
        ...base,
        whenText: `${dayLabelCap(next.orderDay)} antes de las ${madridTime(next.deadline)}, ${base.deliveryText}`,
      });
    }
  }
  const byDeadline = (a, b) =>
    (a.deadline || '9999').localeCompare(b.deadline || '9999') || a.name.localeCompare(b.name, 'es');
  pending.sort(byDeadline);
  done.sort(byDeadline);
  idle.sort(byDeadline);
  return { pending, done, idle, sinDias, sinProveedor: { enRotura: sinProveedorRotura } };
}

/** Latest registered value per product, with what the Estado table needs. */
function productStates(data, today) {
  const lastSession = data.sessions[data.sessions.length - 1] || null;
  const supplierName = new Map(data.suppliers.map((s) => [s.id, s.name]));
  const states = [];
  for (const p of data.products) {
    const series = data.seriesByProduct.get(p.id) || [];
    const last = series[series.length - 1];
    if (!last) continue;
    const status = stockStatus(last.qty, p.min, p.max);
    let inusual = null;
    if (lastSession && last.sessionId === lastSession.id && series.length >= 2) {
      const prev = series[series.length - 2];
      if (isValorInusual(last.qty, prev.qty)) {
        inusual = `Valor inusual: de ${fmtNum(prev.qty)} a ${withUnit(last.qty, p.unit)}`;
      }
    }
    states.push({
      productId: p.id,
      name: p.name,
      status,
      statusText: STOCK_STATUS_LABELS[status],
      stock: last.qty,
      min: p.min,
      max: p.max,
      stockText: withUnit(last.qty, p.unit),
      // Estado shows an empty cell when there is no minimum or maximum.
      minText: p.min > 0 ? withUnit(p.min, p.unit) : '',
      maxText: p.max != null ? withUnit(p.max, p.unit) : '',
      supplierName: p.supplierId ? supplierName.get(p.supplierId) || 'Sin proveedor' : 'Sin proveedor',
      inusual,
    });
  }
  states.sort(compareBySeverity);
  return states;
}

function figures(states) {
  const card = (status, explanation) => {
    const names = states.filter((s) => s.status === status).map((s) => s.name);
    return { status, title: STOCK_STATUS_LABELS[status], count: names.length, names: names.slice(0, 3), more: Math.max(0, names.length - 3), explanation };
  };
  return [
    card('en_rotura', 'Por debajo del mínimo.'),
    card('casi_minimo', 'Hasta un 20 % por encima del mínimo.'),
    card('encima_maximo', 'Más de lo que cabe en tienda.'),
  ];
}

function recepcion(data, today) {
  const supplierName = new Map(data.suppliers.map((s) => [s.id, s.name]));
  const products = data.products.map((p) => ({
    productId: p.id,
    name: p.name,
    unit: p.unit,
    supplierId: p.supplierId,
    series: data.seriesByProduct.get(p.id) || [],
  }));
  const countDays = [...new Set(data.sessions.map((s) => s.day))];
  // Día: the expected delivery day of the Hecho, or the count that saw the rise. Newest first.
  return receptionRows(products, data.hechos, countDays, today)
    .map((r) => {
      const line = recepcionEstado(r);
      const day = r.hecho ? r.hecho.deliveryDate : r.day;
      return {
        day,
        dayText: dayLabelCap(day),
        supplierName: r.supplierId ? supplierName.get(r.supplierId) || 'Sin proveedor' : 'Sin proveedor',
        kind: line.kind,
        estado: line.estado,
        productsText: line.productsText,
      };
    })
    .sort((a, b) => b.day.localeCompare(a.day) || a.supplierName.localeCompare(b.supplierName, 'es'));
}

function tendencias(data) {
  const lastDay = data.sessions[data.sessions.length - 1]?.day;
  if (!lastDay) return [];
  const out = [];
  for (const p of data.products) {
    if (!isDaily(p)) continue;
    const series = data.seriesByProduct.get(p.id) || [];
    const trend = usageTrend(useIntervals(dayEndSeries(series)), lastDay);
    if (!trend || trend.change == null) continue;
    const label = trendLabel(trend.change);
    // Uso al día: the last 7 days against Antes, the average of the 4 weeks before them.
    const now = trend.last7 != null ? trend.last7 / 7 : null;
    const before = trend.before4w / 7;
    out.push({
      productId: p.id,
      name: p.name,
      nowPerDay: now,
      beforePerDay: before,
      nowText: now != null ? withUnit(Math.round(now * 10) / 10, p.unit) : 'Sin dato',
      beforeText: withUnit(Math.round(before * 10) / 10, p.unit),
      change: trend.change,
      changeText: label.text,
      shown: Math.abs(trend.change) >= TREND_SHOWN - 1e-9,
    });
  }
  out.sort((a, b) => Math.abs(b.change) - Math.abs(a.change) || a.name.localeCompare(b.name, 'es'));
  return out;
}

const ROTURA_MIN_COUNTED = 7;

/** Tendencias, chart A: the 8 products with the most days in rotura in the last 4 weeks. */
function roturaRanking(data) {
  const lastDay = data.sessions[data.sessions.length - 1]?.day;
  if (!lastDay) return [];
  const rows = [];
  for (const p of data.products) {
    if (!(p.min > 0)) continue;
    const r = roturaDays(dayEndSeries(data.seriesByProduct.get(p.id) || []), p.min, p.max, lastDay);
    // At least 7 counted days in the 4 weeks, so one bad day never reads as the worst product.
    if (r.total >= ROTURA_MIN_COUNTED && r.days > 0) rows.push({ productId: p.id, name: p.name, days: r.days, total: r.total, text: `${r.days} de ${r.total} ${r.total === 1 ? 'día' : 'días'}` });
  }
  rows.sort((a, b) => b.days - a.days || b.days / b.total - a.days / a.total || a.name.localeCompare(b.name, 'es'));
  return rows.slice(0, 8);
}

const USO_SEMANA_MIN_DAYS = 5;

/** Tendencias, chart B: average use per weekday, last 4 weeks, for the 5 daily products whose busiest day stands out most. */
function usoSemana(data) {
  const lastDay = data.sessions[data.sessions.length - 1]?.day;
  if (!lastDay) return [];
  const rows = [];
  for (const p of data.products) {
    if (!isDaily(p)) continue;
    const avg = weekdayAverages(useIntervals(dayEndSeries(data.seriesByProduct.get(p.id) || [])), lastDay);
    const known = avg.byWeekday.filter((v) => v != null);
    // At least 5 weekdays with data, so a row is mostly numbers, not "Sin dato".
    if (!(avg.total > 0) || known.length < USO_SEMANA_MIN_DAYS) continue;
    const { score, peakIndex } = weekdayPeak(avg.byWeekday);
    rows.push({
      productId: p.id,
      name: p.name,
      unit: p.unit || '',
      score,
      values: avg.byWeekday,
      texts: avg.byWeekday.map((v) => (v == null ? 'Sin dato' : fmtUse(v))),
      peakIndex,
    });
  }
  // Ranked by how much the weekday matters (busiest day against the weekly average), not by
  // total use, which would mix kg and ud.
  rows.sort((a, b) => b.score - a.score || a.name.localeCompare(b.name, 'es'));
  return rows.slice(0, 5).map(({ score, ...r }) => r);
}

function calendario(data, today) {
  const withProducts = new Set(data.products.map((p) => p.supplierId).filter(Boolean));
  const weekStart = calendarWeekStart(today);
  const cal = orderCalendar(
    data.suppliers.filter((s) => withProducts.has(s.id)),
    weekStart,
  );
  // Suppliers work by weekday: the columns are Lun to Dom, with no dates.
  return {
    days: cal.days.map((d) => ({ day: d, short: weekdayShort(d), long: weekdayLong(d) })),
    rows: cal.rows.map((r) => ({
      supplierId: r.supplierId,
      name: r.name,
      reglas: reglasLine(r.supplier),
      cells: r.cells,
    })),
    sinDias: cal.sinDias,
  };
}

/** Registro: one row per day, newest first, from `beforeDay` (exclusive) backwards. */
export async function buildRegistro(now, beforeDay = null, client = pool) {
  const today = madridDayKey(now);
  const end = beforeDay ? addDays(beforeDay, -1) : today;
  const { rows: first } = await client.query(
    `SELECT min(started_at) AS first FROM count_sessions WHERE status = 'cerrado' AND submitted_at IS NOT NULL`,
  );
  if (!first[0]?.first) return { rows: [], nextBefore: null };
  const firstDay = madridDayKey(first[0].first);
  const start = [addDays(end, -(REGISTRO_PAGE_DAYS - 1)), firstDay].sort()[1];
  if (end < firstDay) return { rows: [], nextBefore: null };
  const { rows: sessions } = await client.query(
    `SELECT cs.id, cs.started_at, cs.counted_by_name,
            COALESCE(cs.first_submitted_at, cs.submitted_at) AS sent_at,
            corr.employee_name AS corrected_by, corr.created_at AS corrected_at
     FROM count_sessions cs
     LEFT JOIN LATERAL (
       SELECT c.employee_name, c.created_at FROM count_corrections c
       WHERE c.session_id = cs.id ORDER BY c.created_at DESC LIMIT 1
     ) corr ON TRUE
     WHERE cs.status = 'cerrado' AND cs.submitted_at IS NOT NULL
       AND (cs.started_at AT TIME ZONE 'Europe/Madrid')::date BETWEEN $1::date AND $2::date
     ORDER BY sent_at ASC`,
    [start, end],
  );
  const byDay = new Map();
  for (const s of sessions) byDay.set(madridDayKey(s.started_at), s);
  const rows = [];
  for (let d = end; d >= start; d = addDays(d, -1)) {
    const s = byDay.get(d);
    if (!s) {
      if (d === today) continue;
      rows.push({ day: d, dayText: shortDayLabel(d), sent: false, timeText: 'No enviado', byText: 'Sin dato' });
      continue;
    }
    let byText = s.counted_by_name || 'Sin nombre';
    if (s.corrected_at) {
      byText += ` (corregido por ${s.corrected_by || 'Sin nombre'} a las ${madridTime(s.corrected_at)})`;
    }
    rows.push({ day: d, dayText: shortDayLabel(d), sent: true, timeText: madridTime(s.sent_at), byText });
  }
  return { rows, nextBefore: start > firstDay ? start : null };
}

async function openCountInfo(client = pool) {
  const { rows } = await client.query(
    `SELECT cs.id, cs.started_at, u.full_name AS started_by_name,
            (SELECT COUNT(*)::int FROM count_lines cl JOIN products p ON p.id = cl.product_id
              WHERE cl.session_id = cs.id AND cl.reviewed = TRUE AND p.is_active = TRUE) AS saved,
            (SELECT COUNT(*)::int FROM products p WHERE p.is_active = TRUE) AS total
     FROM count_sessions cs
     LEFT JOIN users u ON u.id = cs.started_by
     WHERE cs.status = 'abierto'
     ORDER BY cs.started_at DESC LIMIT 1`,
  );
  return rows[0] || null;
}

async function lastEmailLine(client = pool) {
  const { rows } = await client.query(
    `SELECT el.status, el.recipients, el.created_at,
            jsonb_extract_path_text(el.snapshot, 'builtAt') AS built_at
     FROM email_log el WHERE el.snapshot IS NOT NULL
     ORDER BY el.created_at DESC LIMIT 1`,
  );
  const e = rows[0];
  if (!e) return null;
  const at = madridTime(e.built_at || e.created_at);
  if (e.status === 'failed') return `El último email diario no se pudo enviar (${at}).`;
  if (e.status === 'skipped') return `Último email diario solo registrado a las ${at}: el envío está desactivado.`;
  const emails = e.recipients || [];
  const { rows: users } = emails.length
    ? await client.query(`SELECT lower(email) AS email, full_name FROM users WHERE lower(email) = ANY($1)`, [emails])
    : { rows: [] };
  const names = emails.map((em) => {
    const u = users.find((x) => x.email === em);
    return u?.full_name ? u.full_name.split(' ')[0] : em;
  });
  const list = names.length <= 1 ? names.join('') : `${names.slice(0, -1).join(', ')} y ${names[names.length - 1]}`;
  return `Email diario enviado a ${list} a las ${at}.`;
}

/** Everything the Panel shows, in one response. */
export async function buildPanel({ now = new Date() } = {}) {
  const today = madridDayKey(now);
  const data = await loadPanelData(now);
  const settings = await loadDailyEmailSettings();
  const open = await openCountInfo();
  const warn = open ? stuckCountWarning({ startedAt: open.started_at }, now, settings) : null;
  const last = data.sessions[data.sessions.length - 1] || null;
  // "Último conteo: viernes 11 a las 21:41." after the bold "Conteo sin enviar." Nothing else.
  const warning = warn
    ? {
        reason: warn.reason,
        text: last
          ? `Último conteo: ${dayLabel(madridDay(last.sentAt))} a las ${madridTime(last.sentAt)}.`
          : 'Aún no hay ningún conteo enviado.',
      }
    : null;

  const summary = {
    countText: last
      ? `Último conteo: ${dayLabel(last.day)}, ${madridTime(last.sentAt)}, enviado por ${last.by}.`
      : 'Aún no hay ningún conteo enviado.',
    emailText: await lastEmailLine(),
  };
  const states = productStates(data, today);
  const orders = buildSupplierOrders(data, now);
  const registro = await buildRegistro(now);

  return {
    generatedAt: new Date(now).toISOString(),
    warning,
    summary,
    figures: figures(states),
    estado: {
      rows: states,
      correctCount: states.filter((s) => s.status === 'ok').length,
      // The latest sent count, midday included ("…, mediodía" on a two-count day).
      footText: last
        ? `Según el último conteo, ${dayLabel(last.day)} a las ${madridTime(last.sentAt)}${last.turno ? `, ${TURNO_LABEL[last.turno].toLowerCase()}` : ''}.`
        : null,
    },
    pedidos: {
      ...orders,
    },
    recepcion: recepcion(data, today),
    tendencias: tendencias(data),
    rotura: roturaRanking(data),
    usoSemana: usoSemana(data),
    calendario: calendario(data, today),
    registro,
  };
}
