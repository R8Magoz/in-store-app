/**
 * Excel export for any period (Ajustes, Exportar a Excel) and per count (Historial).
 *
 * Four sheets, always the same: Resumen, Conteos, Por producto, Incidencias.
 * "Por producto" adapts to the period: up to 31 days one column per day (stock counted);
 * up to 6 months one column per ISO week (that week's use, from the Panel's use rule);
 * beyond, one column per month (that month's use). Weekly-counted products have no use
 * figure: in the week and month views they show the stock at the last count of the column.
 *
 * buildExportWorkbook() is pure (data in, workbook out) so unit tests need no database;
 * loadExportData() reads the database. No prices anywhere.
 */
import ExcelJS from 'exceljs';
import { pool } from '../db.js';
import {
  STOCK_STATUS_COLOURS,
  STOCK_STATUS_LABELS,
  VALOR_INUSUAL_COLOUR,
  isValorInusual,
  stockStatus,
} from './stockLevel.js';
import { addDays, dayDiff, dayEndSeries, useIntervals } from './panelRules.js';
import { TURNO_LABEL } from './turnos.js';
import { isoWeekdayOfDayKey, madridDayKey } from './dailyEmailSchedule.js';

const MADRID = 'Europe/Madrid';
const LOOKBACK_DAYS = 120;

const WEEKDAYS = ['domingo', 'lunes', 'martes', 'miércoles', 'jueves', 'viernes', 'sábado'];
const WEEKDAYS_SHORT = ['dom', 'lun', 'mar', 'mié', 'jue', 'vie', 'sáb'];
const MONTHS = ['enero', 'febrero', 'marzo', 'abril', 'mayo', 'junio', 'julio', 'agosto', 'septiembre', 'octubre', 'noviembre', 'diciembre'];
const MONTHS_SHORT = ['ene', 'feb', 'mar', 'abr', 'may', 'jun', 'jul', 'ago', 'sept', 'oct', 'nov', 'dic'];

export const SHEET_NAMES = ['Resumen', 'Conteos', 'Por producto', 'Incidencias'];

/** The status words, from the one shared rule (services/stockLevel.js). */
export const STATUS_TEXT = {
  ok: STOCK_STATUS_LABELS.ok,
  casi_minimo: STOCK_STATUS_LABELS.casi_minimo,
  en_rotura: STOCK_STATUS_LABELS.en_rotura,
  encima_maximo: STOCK_STATUS_LABELS.encima_maximo,
  inusual: 'Valor inusual',
};

const STATUS_COLOUR = {
  ok: STOCK_STATUS_COLOURS.ok,
  casi_minimo: STOCK_STATUS_COLOURS.casi_minimo,
  en_rotura: STOCK_STATUS_COLOURS.en_rotura,
  encima_maximo: STOCK_STATUS_COLOURS.encima_maximo,
  inusual: VALOR_INUSUAL_COLOUR,
};

const HEADER_FILL = 'FFE8E9F3';
const DATE_FMT = 'dd/mm/yyyy';

/* ------------------------------------------------------------------ days and labels */

function parts(dayKey) {
  const [y, m, d] = dayKey.split('-').map(Number);
  return { y, m, d, dow: new Date(Date.UTC(y, m - 1, d, 12)).getUTCDay() };
}

/** Excel date cell value: the calendar day at UTC midnight (shown as dd/mm/yyyy). */
export function excelDate(dayKey) {
  const { y, m, d } = parts(dayKey);
  return new Date(Date.UTC(y, m - 1, d));
}

/** "mar 24", or "mié 11 nov" when the period covers more than one month. */
export function dayColumnLabel(dayKey, withMonth = false) {
  const { m, d, dow } = parts(dayKey);
  return withMonth ? `${WEEKDAYS_SHORT[dow]} ${d} ${MONTHS_SHORT[m - 1]}` : `${WEEKDAYS_SHORT[dow]} ${d}`;
}

/** "10 dic 2026" */
function shortDate(dayKey) {
  const { y, m, d } = parts(dayKey);
  return `${d} ${MONTHS_SHORT[m - 1]} ${y}`;
}

/** "Solana conteo 10 dic 2026.xlsx", "Solana conteos 1 a 30 nov 2026.xlsx". */
export function exportFileName(desde, hasta) {
  if (desde === hasta) return `Solana conteo ${shortDate(desde)}.xlsx`;
  const a = parts(desde);
  const b = parts(hasta);
  let from;
  if (a.y !== b.y) from = shortDate(desde);
  else if (a.m !== b.m) from = `${a.d} ${MONTHS_SHORT[a.m - 1]}`;
  else from = `${a.d}`;
  return `Solana conteos ${from} a ${shortDate(hasta)}.xlsx`;
}

/** "del 1 al 30 de noviembre de 2026", or "10 de diciembre de 2026" for one day. */
export function periodText(desde, hasta) {
  const a = parts(desde);
  const b = parts(hasta);
  const long = (p) => `${p.d} de ${MONTHS[p.m - 1]} de ${p.y}`;
  if (desde === hasta) return long(a);
  if (a.y === b.y && a.m === b.m) return `del ${a.d} al ${b.d} de ${MONTHS[b.m - 1]} de ${b.y}`;
  if (a.y === b.y) return `del ${a.d} de ${MONTHS[a.m - 1]} al ${b.d} de ${MONTHS[b.m - 1]} de ${b.y}`;
  return `del ${long(a)} al ${long(b)}`;
}

function addMonths(dayKey, n) {
  const { y, m, d } = parts(dayKey);
  return new Date(Date.UTC(y, m - 1 + n, d, 12)).toISOString().slice(0, 10);
}

/** 'day' up to 31 days, 'week' up to 6 months, 'month' beyond. */
export function exportMode(desde, hasta) {
  const days = dayDiff(desde, hasta) + 1;
  if (days <= 31) return 'day';
  if (hasta < addMonths(desde, 6)) return 'week';
  return 'month';
}

/** ISO week number and the Monday of the ISO week of a day. */
function isoWeek(dayKey) {
  const monday = addDays(dayKey, 1 - isoWeekdayOfDayKey(dayKey));
  const thursday = addDays(monday, 3);
  const { y } = parts(thursday);
  const week = Math.floor(dayDiff(`${y}-01-01`, thursday) / 7) + 1;
  return { week, monday };
}

/** "Semana 48, 23 a 29 nov", "Semana 49, 30 nov a 6 dic". */
function weekLabel(week, monday) {
  const sunday = addDays(monday, 6);
  const a = parts(monday);
  const b = parts(sunday);
  const from = a.m === b.m ? `${a.d}` : `${a.d} ${MONTHS_SHORT[a.m - 1]}`;
  return `Semana ${week}, ${from} a ${b.d} ${MONTHS_SHORT[b.m - 1]}`;
}

/**
 * Columns of "Por producto" for the period.
 * @returns {{ key: string, label: string, from: string, to: string }[]} from/to are inclusive and clipped to the period
 */
export function periodColumns(desde, hasta, mode = exportMode(desde, hasta)) {
  const cols = [];
  if (mode === 'day') {
    const withMonth = desde.slice(0, 7) !== hasta.slice(0, 7);
    for (let d = desde; d <= hasta; d = addDays(d, 1)) cols.push({ key: d, label: dayColumnLabel(d, withMonth), from: d, to: d });
    return cols;
  }
  if (mode === 'week') {
    let { week, monday } = isoWeek(desde);
    while (monday <= hasta) {
      const sunday = addDays(monday, 6);
      cols.push({
        key: monday,
        label: weekLabel(week, monday),
        from: monday < desde ? desde : monday,
        to: sunday > hasta ? hasta : sunday,
      });
      monday = addDays(monday, 7);
      week = isoWeek(monday).week;
    }
    return cols;
  }
  let { y, m } = parts(desde);
  for (;;) {
    const first = `${y}-${String(m).padStart(2, '0')}-01`;
    if (first > hasta) break;
    const last = addDays(addMonths(first, 1), -1);
    cols.push({
      key: first,
      label: `${MONTHS_SHORT[m - 1]} ${y}`,
      from: first < desde ? desde : first,
      to: last > hasta ? hasta : last,
    });
    m += 1;
    if (m > 12) {
      m = 1;
      y += 1;
    }
  }
  return cols;
}

/* ------------------------------------------------------------------ rows */

function fmtNum(n) {
  return new Intl.NumberFormat('es-ES', { maximumFractionDigits: 3 }).format(Number(n) || 0);
}

function withUnit(n, unit) {
  return unit ? `${fmtNum(n)} ${unit}` : fmtNum(n);
}

/** Estado of one counted value: the stock status, or "Valor inusual" when the status is otherwise fine. */
export function rowStatus(qty, previous, min, max) {
  const s = stockStatus(qty, min, max);
  if (s === 'en_rotura' || s === 'encima_maximo') return s;
  if (isValorInusual(qty, previous)) return 'inusual';
  return s;
}

/** Detalle for Incidencias. */
export function incidenciaDetail(kind, row) {
  const contado = `Contado ${withUnit(row.qty, row.unit)}`;
  if (kind === 'en_rotura') {
    return `${contado}, mínimo ${withUnit(row.min, row.unit)}${Number(row.qty) <= 0 ? ', sin stock' : ''}`;
  }
  if (kind === 'casi_minimo') return `${contado}, mínimo ${withUnit(row.min, row.unit)}`;
  if (kind === 'encima_maximo') return `${contado}, máximo ${withUnit(row.max, row.unit)}`;
  return `De ${fmtNum(row.previous)} a ${withUnit(row.qty, row.unit)} entre dos conteos seguidos`;
}

/**
 * Conteos rows and Incidencias events for the sessions inside the period.
 * @param {ExportData} data
 */
export function buildRows(data) {
  const products = new Map(data.products.map((p) => [p.id, p]));
  const sessions = new Map(data.sessions.map((s) => [s.id, s]));
  const conteos = [];
  for (const [productId, series] of data.series) {
    const p = products.get(productId);
    if (!p) continue;
    for (let i = 0; i < series.length; i += 1) {
      const point = series[i];
      if (point.day < data.desde || point.day > data.hasta) continue;
      const s = sessions.get(point.sessionId);
      const previous = i > 0 ? series[i - 1].qty : null;
      conteos.push({
        day: point.day,
        time: s.time,
        turno: s.turno || null,
        sortKey: s.sentAt,
        countedBy: s.by,
        family: p.family || '',
        product: p.name,
        unit: p.unit || '',
        previous,
        qty: point.qty,
        diff: previous == null ? null : point.qty - previous,
        min: p.min,
        max: p.max,
        status: rowStatus(point.qty, previous, p.min, p.max),
        stockStatus: stockStatus(point.qty, p.min, p.max),
        inusual: isValorInusual(point.qty, previous),
        supplier: p.supplierName || 'Sin proveedor',
        correctedBy: data.corrections.get(`${point.sessionId}|${productId}`) || '',
      });
    }
  }
  // Newest count first; inside a count, by family and product.
  conteos.sort(
    (a, b) =>
      String(b.sortKey).localeCompare(String(a.sortKey)) ||
      a.family.localeCompare(b.family, 'es') ||
      a.product.localeCompare(b.product, 'es'),
  );
  const incidencias = [];
  for (const r of conteos) {
    if (r.stockStatus !== 'ok') incidencias.push({ day: r.day, product: r.product, kind: r.stockStatus, detail: incidenciaDetail(r.stockStatus, r) });
    if (r.inusual) incidencias.push({ day: r.day, product: r.product, kind: 'inusual', detail: incidenciaDetail('inusual', r) });
  }
  return { conteos, incidencias };
}

function isWeekly(p) {
  const days = p.compulsoryDays || [];
  return days.length > 0 && days.length < 7;
}

/**
 * "Por producto" rows: values per column (numbers or null), plus Media and Stock al final
 * in the week and month views.
 */
export function buildPorProducto(data, mode, columns) {
  const rows = [];
  const active = data.products.filter((p) => p.isActive !== false).sort((a, b) => a.name.localeCompare(b.name, 'es'));
  for (const p of active) {
    const series = data.series.get(p.id) || [];
    const inPeriod = series.filter((pt) => pt.day >= data.desde && pt.day <= data.hasta);
    const last = inPeriod[inPeriod.length - 1];
    // A day's value is its night count, or its only count (dayEndSeries); a week or a month
    // takes the last of those.
    const lastIn = (from, to) => {
      const pts = dayEndSeries(inPeriod.filter((pt) => pt.day >= from && pt.day <= to));
      return pts.length ? pts[pts.length - 1].qty : null;
    };
    if (mode === 'day') {
      rows.push({ product: p.name, unit: p.unit || '', min: p.min, values: columns.map((c) => lastIn(c.from, c.to)) });
      continue;
    }
    const weekly = isWeekly(p);
    let values;
    if (weekly) {
      values = columns.map((c) => lastIn(c.from, c.to));
    } else {
      const intervals = useIntervals(dayEndSeries(series), data.hechoDates.get(p.supplierId) || []).filter((iv) => !iv.skipped);
      values = columns.map((c) => {
        const ivs = intervals.filter((iv) => iv.toDay >= c.from && iv.toDay <= c.to);
        if (!ivs.length) return null;
        return Math.round(ivs.reduce((sum, iv) => sum + iv.use, 0) * 1000) / 1000;
      });
    }
    const withData = values.filter((v) => v != null);
    const media = !weekly && withData.length ? Math.round((withData.reduce((a, b) => a + b, 0) / withData.length) * 10) / 10 : null;
    rows.push({
      product: p.name,
      unit: p.unit || '',
      min: p.min,
      weekly,
      values,
      media,
      final: last ? last.qty : null,
    });
  }
  return rows;
}

/** Live preview for the Exportar screen. */
export function exportPreview(data) {
  const { conteos, incidencias } = buildRows(data);
  const sentDays = new Set(data.sessions.filter((s) => s.day >= data.desde && s.day <= data.hasta).map((s) => s.day));
  const mode = exportMode(data.desde, data.hasta);
  return {
    desde: data.desde,
    hasta: data.hasta,
    fileName: exportFileName(data.desde, data.hasta),
    mode,
    days: dayDiff(data.desde, data.hasta) + 1,
    counts: data.sessions.filter((s) => s.day >= data.desde && s.day <= data.hasta).length,
    sentDays: sentDays.size,
    rows: conteos.length,
    products: data.products.filter((p) => p.isActive !== false).length,
    columns: periodColumns(data.desde, data.hasta, mode).length,
    incidencias: incidencias.length,
  };
}

/* ------------------------------------------------------------------ workbook */

function styleHeaderRow(row) {
  row.font = { bold: true };
  row.alignment = { vertical: 'middle' };
  row.eachCell((cell) => {
    cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: HEADER_FILL } };
    cell.border = { bottom: { style: 'thin', color: { argb: 'FFD8D4CB' } } };
  });
}

/** Header row bold, filled, frozen, with an autofilter over the table. */
function finishTable(ws, headerRow, columnCount, lastRow) {
  styleHeaderRow(ws.getRow(headerRow));
  ws.views = [{ state: 'frozen', ySplit: headerRow, xSplit: 0 }];
  ws.autoFilter = {
    from: { row: headerRow, column: 1 },
    to: { row: Math.max(headerRow, lastRow), column: columnCount },
  };
}

function colour(cell, status) {
  cell.font = { color: { argb: `FF${STATUS_COLOUR[status].slice(1)}` } };
}

function madridLongDateTime(at) {
  const date = new Intl.DateTimeFormat('es-ES', { timeZone: MADRID, day: 'numeric', month: 'long', year: 'numeric' }).format(at);
  const time = new Intl.DateTimeFormat('es-ES', { timeZone: MADRID, hour: '2-digit', minute: '2-digit', hourCycle: 'h23' }).format(at);
  return `${date}, ${time}`;
}

/**
 * @typedef {{
 *   desde: string, hasta: string, generatedAt: Date, generatedBy: string,
 *   products: { id, name, family, unit, min, max, supplierId, supplierName, compulsoryDays, isActive }[],
 *   sessions: { id, day, time, sentAt, by }[],
 *   series: Map<string, { day: string, qty: number, sessionId: string }[]>,
 *   corrections: Map<string, string>,
 *   hechoDates: Map<string, string[]>,
 * }} ExportData
 */

/** Build the workbook (pure). */
export function buildExportWorkbook(data) {
  const wb = new ExcelJS.Workbook();
  wb.creator = 'Solana';
  wb.created = data.generatedAt;
  const { conteos, incidencias } = buildRows(data);
  const mode = exportMode(data.desde, data.hasta);
  const columns = periodColumns(data.desde, data.hasta, mode);
  const sessionsIn = data.sessions.filter((s) => s.day >= data.desde && s.day <= data.hasta);
  const sentDays = new Set(sessionsIn.map((s) => s.day)).size;
  const days = dayDiff(data.desde, data.hasta) + 1;

  // 1. Resumen
  const resumen = wb.addWorksheet('Resumen');
  resumen.columns = [
    { header: 'Dato', key: 'dato', width: 30 },
    { header: 'Valor', key: 'valor', width: 44 },
  ];
  const count = (pred) => conteos.filter(pred).length;
  const resumenRows = [
    ['Periodo', periodText(data.desde, data.hasta)],
    ['Generado', `${madridLongDateTime(data.generatedAt)}, por ${data.generatedBy}`],
    ['Conteos enviados', `${sentDays} de ${days} ${days === 1 ? 'día' : 'días'}`],
    ['Productos activos', data.products.filter((p) => p.isActive !== false).length],
    ['Veces en rotura', count((r) => r.stockStatus === 'en_rotura')],
    ['Veces casi en el mínimo', count((r) => r.stockStatus === 'casi_minimo')],
    ['Veces por encima del máximo', count((r) => r.stockStatus === 'encima_maximo')],
    ['Valores inusuales', count((r) => r.inusual)],
  ];
  for (const [dato, valor] of resumenRows) resumen.addRow({ dato, valor });
  finishTable(resumen, 1, 2, resumen.rowCount);

  // 2. Conteos
  const ws = wb.addWorksheet('Conteos');
  ws.columns = [
    { header: 'Fecha', key: 'fecha', width: 12, style: { numFmt: DATE_FMT } },
    { header: 'Día', key: 'dia', width: 11 },
    { header: 'Hora', key: 'hora', width: 8 },
    { header: 'Turno', key: 'turno', width: 10 },
    { header: 'Contado por', key: 'por', width: 16 },
    { header: 'Familia', key: 'familia', width: 18 },
    { header: 'Producto', key: 'producto', width: 30 },
    { header: 'Unidad', key: 'unidad', width: 8 },
    { header: 'Antes', key: 'antes', width: 10 },
    { header: 'Ahora', key: 'ahora', width: 10 },
    { header: 'Diferencia', key: 'diferencia', width: 11 },
    { header: 'Mínimo', key: 'minimo', width: 10 },
    { header: 'Estado', key: 'estado', width: 22 },
    { header: 'Proveedor', key: 'proveedor', width: 26 },
    { header: 'Corregido por', key: 'corregido', width: 16 },
  ];
  for (const r of conteos) {
    const row = ws.addRow({
      fecha: excelDate(r.day),
      dia: WEEKDAYS[parts(r.day).dow],
      hora: r.time,
      // Mediodía or Noche on two-count days; an empty cell on one-count days.
      turno: r.turno ? TURNO_LABEL[r.turno] : null,
      por: r.countedBy,
      familia: r.family,
      producto: r.product,
      unidad: r.unit,
      antes: r.previous,
      ahora: r.qty,
      diferencia: r.diff,
      minimo: r.min > 0 ? r.min : null,
      estado: STATUS_TEXT[r.status],
      proveedor: r.supplier,
      corregido: r.correctedBy,
    });
    colour(row.getCell('estado'), r.status);
  }
  finishTable(ws, 1, 15, ws.rowCount);

  // 3. Por producto
  const pp = wb.addWorksheet('Por producto');
  const porProducto = buildPorProducto(data, mode, columns);
  const fixed = [
    { header: 'Producto', key: 'producto', width: 30 },
    { header: 'Unidad', key: 'unidad', width: 8 },
    { header: 'Mínimo', key: 'minimo', width: 10 },
  ];
  const periodCols = columns.map((c, i) => ({ header: c.label, key: `c${i}`, width: mode === 'day' ? 9 : mode === 'week' ? 22 : 11 }));
  const tail =
    mode === 'day'
      ? []
      : [
          { header: mode === 'week' ? 'Media semanal' : 'Media mensual', key: 'media', width: 15 },
          { header: 'Stock al final', key: 'final', width: 14 },
        ];
  const ppColumns = [...fixed, ...periodCols, ...tail];
  pp.columns = ppColumns.map(({ key, width }) => ({ key, width }));
  let headerRow = 1;
  if (mode !== 'day') {
    // Note row above the column titles (the titles row carries the autofilter).
    pp.getRow(1).getCell(1).value =
      mode === 'week'
        ? 'Uso de cada semana, calculado a partir de los conteos. Los productos que se cuentan una vez por semana muestran el stock contado en lugar del uso.'
        : 'Uso de cada mes, calculado a partir de los conteos. Los productos que se cuentan una vez por semana muestran el stock contado en lugar del uso.';
    pp.getRow(1).font = { italic: true };
    pp.mergeCells(1, 1, 1, ppColumns.length);
    headerRow = 2;
  }
  const titles = pp.getRow(headerRow);
  ppColumns.forEach((c, i) => {
    titles.getCell(i + 1).value = c.header;
  });
  for (const r of porProducto) {
    const values = { producto: r.weekly ? `${r.product} (stock contado)` : r.product, unidad: r.unit, minimo: r.min > 0 ? r.min : null };
    r.values.forEach((v, i) => {
      values[`c${i}`] = v;
    });
    if (mode !== 'day') {
      values.media = r.media;
      values.final = r.final;
    }
    pp.addRow(values);
  }
  finishTable(pp, headerRow, ppColumns.length, pp.rowCount);
  if (mode !== 'day') pp.views = [{ state: 'frozen', ySplit: 2, xSplit: 1 }];
  else pp.views = [{ state: 'frozen', ySplit: 1, xSplit: 1 }];

  // 4. Incidencias
  const inc = wb.addWorksheet('Incidencias');
  inc.columns = [
    { header: 'Fecha', key: 'fecha', width: 12, style: { numFmt: DATE_FMT } },
    { header: 'Producto', key: 'producto', width: 30 },
    { header: 'Tipo', key: 'tipo', width: 22 },
    { header: 'Detalle', key: 'detalle', width: 48 },
  ];
  for (const e of incidencias) {
    const row = inc.addRow({ fecha: excelDate(e.day), producto: e.product, tipo: STATUS_TEXT[e.kind], detalle: e.detail });
    colour(row.getCell('tipo'), e.kind);
  }
  finishTable(inc, 1, 4, inc.rowCount);

  return wb;
}

/* ------------------------------------------------------------------ database */

/** Everything the export needs for [desde, hasta] (Madrid days), with a lookback for "Antes" and use. */
export async function loadExportData({ desde, hasta, now = new Date(), userId = null }, client = pool) {
  const from = addDays(desde, -LOOKBACK_DAYS);
  const { rows: sessions } = await client.query(
    `SELECT id, started_at, counted_by_name, turno, COALESCE(first_submitted_at, submitted_at) AS sent_at
     FROM count_sessions
     WHERE status = 'cerrado' AND submitted_at IS NOT NULL
       AND (started_at AT TIME ZONE 'Europe/Madrid')::date BETWEEN $1::date AND $2::date
     ORDER BY COALESCE(first_submitted_at, submitted_at) ASC`,
    [from, hasta],
  );
  const ids = sessions.map((s) => s.id);
  const { rows: lines } = ids.length
    ? await client.query(
        `SELECT session_id, product_id, counted_qty::float8 AS qty
         FROM count_lines WHERE reviewed = TRUE AND session_id = ANY($1::uuid[])`,
        [ids],
      )
    : { rows: [] };
  const { rows: corrections } = ids.length
    ? await client.query(
        `SELECT DISTINCT ON (session_id, product_id) session_id, product_id, employee_name
         FROM count_corrections WHERE session_id = ANY($1::uuid[])
         ORDER BY session_id, product_id, created_at DESC`,
        [ids],
      )
    : { rows: [] };
  const { rows: products } = await client.query(
    `SELECT p.id, p.name, p.is_active, p.min_stock::float8 AS min_stock, p.max_stock::float8 AS max_stock,
            p.compulsory_days, f.name AS family, u.abrev AS unit, pref.supplier_id, pref.supplier_name
     FROM products p
     LEFT JOIN families f ON f.id = p.family_id
     LEFT JOIN units u ON u.id = p.unit_base_id
     LEFT JOIN LATERAL (
       SELECT ps.supplier_id, s.name AS supplier_name
       FROM product_suppliers ps JOIN suppliers s ON s.id = ps.supplier_id
       WHERE ps.product_id = p.id AND ps.is_preferred = TRUE
       ORDER BY ps.updated_at DESC NULLS LAST LIMIT 1
     ) pref ON TRUE`,
  );
  const { rows: hechos } = await client.query(
    `SELECT supplier_id, to_char(delivery_date, 'YYYY-MM-DD') AS day FROM supplier_orders_done WHERE delivery_date >= $1::date`,
    [from],
  );
  const { rows: users } = userId
    ? await client.query(`SELECT full_name, email FROM users WHERE id = $1`, [userId])
    : { rows: [] };

  const sessionList = sessions.map((s) => ({
    id: s.id,
    day: madridDayKey(s.started_at),
    sentAt: new Date(s.sent_at).toISOString(),
    time: new Intl.DateTimeFormat('es-ES', { timeZone: MADRID, hour: '2-digit', minute: '2-digit', hourCycle: 'h23' }).format(new Date(s.sent_at)),
    by: s.counted_by_name || 'Sin nombre',
    turno: s.turno || null,
  }));
  const order = new Map(sessionList.map((s, i) => [s.id, i]));
  const series = new Map();
  for (const l of lines) {
    const idx = order.get(l.session_id);
    if (idx == null) continue;
    if (!series.has(l.product_id)) series.set(l.product_id, []);
    series
      .get(l.product_id)
      .push({ idx, day: sessionList[idx].day, qty: Number(l.qty), sessionId: l.session_id, turno: sessionList[idx].turno });
  }
  for (const list of series.values()) list.sort((a, b) => a.idx - b.idx);
  const hechoDates = new Map();
  for (const h of hechos) {
    if (!hechoDates.has(h.supplier_id)) hechoDates.set(h.supplier_id, []);
    hechoDates.get(h.supplier_id).push(h.day);
  }
  return {
    desde,
    hasta,
    generatedAt: now,
    generatedBy: users[0]?.full_name?.trim() || users[0]?.email || 'Sin nombre',
    products: products.map((p) => ({
      id: p.id,
      name: p.name,
      isActive: p.is_active,
      family: p.family || '',
      unit: p.unit || '',
      min: Number(p.min_stock) || 0,
      max: p.max_stock == null ? null : Number(p.max_stock),
      compulsoryDays: (p.compulsory_days || []).map(Number),
      supplierId: p.supplier_id || null,
      supplierName: p.supplier_name || null,
    })),
    sessions: sessionList,
    series,
    corrections: new Map(corrections.map((c) => [`${c.session_id}|${c.product_id}`, c.employee_name || 'Sin nombre'])),
    hechoDates,
  };
}
