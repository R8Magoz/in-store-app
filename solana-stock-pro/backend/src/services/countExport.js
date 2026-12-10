import ExcelJS from 'exceljs';
import { compulsoryDaysText } from './compulsoryDays.js';
import { pool } from '../db.js';
import { getStock } from './stock.js';

function asDate(value) {
  if (!value) return null;
  const d = value instanceof Date ? value : new Date(value);
  return Number.isNaN(d.getTime()) ? null : d;
}

function styleHeader(row) {
  row.font = { bold: true };
  row.alignment = { vertical: 'middle' };
}

/**
 * Parse YYYY-MM-DD as Europe/Madrid day bounds in UTC timestamps for SQL.
 * @param {string} ymd
 * @param {'start'|'end'} edge
 */
export function madridDayBound(ymd, edge) {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(String(ymd || '').trim());
  if (!m) return null;
  const y = Number(m[1]);
  const mo = Number(m[2]);
  const d = Number(m[3]);
  // Approximate Madrid offset: use Intl to get offset for that local noon.
  const probe = new Date(Date.UTC(y, mo - 1, d, 12, 0, 0));
  const parts = new Intl.DateTimeFormat('en-US', {
    timeZone: 'Europe/Madrid',
    timeZoneName: 'shortOffset',
  }).formatToParts(probe);
  const off = parts.find((p) => p.type === 'timeZoneName')?.value || 'GMT+1';
  const om = /GMT([+-])(\d+)(?::?(\d+))?/.exec(off);
  let offsetMin = 60;
  if (om) {
    const sign = om[1] === '-' ? -1 : 1;
    offsetMin = sign * (Number(om[2]) * 60 + Number(om[3] || 0));
  }
  if (edge === 'start') {
    // local 00:00 → UTC
    return new Date(Date.UTC(y, mo - 1, d, 0, 0, 0) - offsetMin * 60_000);
  }
  // local end of day 23:59:59.999
  return new Date(Date.UTC(y, mo - 1, d, 23, 59, 59, 999) - offsetMin * 60_000);
}

/**
 * @param {{ desde: string, hasta: string }} range
 */
export function assertExportRange({ desde, hasta }) {
  const start = madridDayBound(desde, 'start');
  const end = madridDayBound(hasta, 'end');
  if (!start || !end) {
    return { ok: false, status: 400, error: 'Las fechas deben ser AAAA-MM-DD' };
  }
  if (start.getTime() > end.getTime()) {
    return { ok: false, status: 400, error: 'Desde debe ser anterior o igual a Hasta' };
  }
  return { ok: true, start, end };
}

/**
 * Build the counts workbook (Conteos / Correcciones / Productos) for a Madrid date range.
 * @param {{ desde: string, hasta: string }} range
 * @returns {Promise<ExcelJS.Buffer>}
 */
export async function buildCountsWorkbook(range) {
  const checked = assertExportRange(range);
  if (!checked.ok) {
    const err = new Error(checked.error);
    err.status = checked.status;
    throw err;
  }
  const { start, end } = checked;

  const workbook = new ExcelJS.Workbook();
  workbook.creator = 'Solana Stock';
  workbook.created = new Date();

  const { rows: sessions } = await pool.query(
    `SELECT cs.id, cs.status, cs.started_at, cs.closed_at, cs.submitted_at,
            cs.revision, cs.counted_by_name,
            (SELECT COUNT(*)::int FROM count_lines cl WHERE cl.session_id = cs.id AND cl.reviewed = TRUE) AS line_count,
            (SELECT COUNT(*)::int FROM count_lines cl
               JOIN products p ON p.id = cl.product_id
              WHERE cl.session_id = cs.id AND cl.reviewed = TRUE
                AND p.min_stock > 0 AND cl.counted_qty < p.min_stock) AS below_min_count,
            (SELECT COUNT(*)::int FROM count_corrections cc WHERE cc.session_id = cs.id) AS correction_count
     FROM count_sessions cs
     WHERE cs.status = 'cerrado'
       AND COALESCE(cs.submitted_at, cs.closed_at, cs.started_at) >= $1
       AND COALESCE(cs.submitted_at, cs.closed_at, cs.started_at) <= $2
     ORDER BY cs.closed_at DESC NULLS LAST, cs.started_at DESC
     LIMIT 500`,
    [start.toISOString(), end.toISOString()],
  );

  const conteos = workbook.addWorksheet('Conteos', {
    views: [{ state: 'frozen', ySplit: 1 }],
  });
  conteos.columns = [
    { header: 'Fecha envío', key: 'submittedAt', width: 18 },
    { header: 'Quién', key: 'who', width: 22 },
    { header: 'Productos', key: 'lineCount', width: 12 },
    { header: 'Bajo mínimo', key: 'belowMin', width: 12 },
    { header: 'Revisión', key: 'revision', width: 10 },
    { header: 'Correcciones', key: 'corrections', width: 12 },
    { header: 'Sesión', key: 'sessionId', width: 38 },
  ];
  styleHeader(conteos.getRow(1));
  for (const s of sessions) {
    const submitted = asDate(s.submitted_at || s.closed_at || s.started_at);
    const row = conteos.addRow({
      submittedAt: submitted,
      who: s.counted_by_name || '',
      lineCount: s.line_count,
      belowMin: s.below_min_count,
      revision: s.revision,
      corrections: s.correction_count,
      sessionId: s.id,
    });
    if (submitted) row.getCell('submittedAt').numFmt = 'dd/mm/yyyy hh:mm';
  }

  const sessionIds = sessions.map((s) => s.id);
  const { rows: corrections } =
    sessionIds.length === 0
      ? { rows: [] }
      : await pool.query(
          `SELECT cc.created_at, cs.submitted_at, cs.counted_by_name AS session_who,
                  p.name AS product_name, u.abrev AS unit_abrev,
                  cc.old_qty::float8 AS old_qty, cc.new_qty::float8 AS new_qty,
                  cc.employee_name, cc.session_id
           FROM count_corrections cc
           JOIN count_sessions cs ON cs.id = cc.session_id
           JOIN products p ON p.id = cc.product_id
           LEFT JOIN units u ON u.id = p.unit_base_id
           WHERE cc.session_id = ANY($1::uuid[])
           ORDER BY cc.created_at DESC
           LIMIT 2000`,
          [sessionIds],
        );

  const corrSheet = workbook.addWorksheet('Correcciones', {
    views: [{ state: 'frozen', ySplit: 1 }],
  });
  corrSheet.columns = [
    { header: 'Fecha', key: 'at', width: 18 },
    { header: 'Producto', key: 'product', width: 28 },
    { header: 'Antes', key: 'oldQty', width: 10 },
    { header: 'Después', key: 'newQty', width: 10 },
    { header: 'Unidad', key: 'unit', width: 10 },
    { header: 'Quién', key: 'who', width: 22 },
    { header: 'Sesión', key: 'sessionId', width: 38 },
  ];
  styleHeader(corrSheet.getRow(1));
  for (const c of corrections) {
    const at = asDate(c.created_at);
    const row = corrSheet.addRow({
      at,
      product: c.product_name,
      oldQty: Number(c.old_qty),
      newQty: Number(c.new_qty),
      unit: c.unit_abrev || '',
      who: c.employee_name || c.session_who || '',
      sessionId: c.session_id,
    });
    if (at) row.getCell('at').numFmt = 'dd/mm/yyyy hh:mm';
  }

  const { rows: products } = await pool.query(
    `SELECT p.id, p.name, p.min_stock::float8 AS min_stock, p.is_active,
            p.compulsory_days, p.count_order,
            f.name AS family_name, u.abrev AS unit_abrev
     FROM products p
     LEFT JOIN families f ON f.id = p.family_id
     LEFT JOIN units u ON u.id = p.unit_base_id
     ORDER BY p.count_order ASC, f.sort_order ASC NULLS LAST, p.name ASC`,
  );
  const stockRows = await getStock(products.map((p) => p.id));
  const qtyById = Object.fromEntries(stockRows.map((s) => [s.productId, s.quantity]));

  const prodSheet = workbook.addWorksheet('Productos', {
    views: [{ state: 'frozen', ySplit: 1 }],
  });
  prodSheet.columns = [
    { header: 'Producto', key: 'name', width: 28 },
    { header: 'Familia', key: 'family', width: 18 },
    { header: 'Unidad', key: 'unit', width: 10 },
    { header: 'Stock', key: 'stock', width: 10 },
    { header: 'Mínimo', key: 'min', width: 10 },
    { header: 'Días obligatorios', key: 'freq', width: 34 },
    { header: 'Activo', key: 'active', width: 10 },
    { header: 'Orden', key: 'order', width: 10 },
  ];
  styleHeader(prodSheet.getRow(1));
  for (const p of products) {
    prodSheet.addRow({
      name: p.name,
      family: p.family_name || '',
      unit: p.unit_abrev || '',
      stock: Number(qtyById[p.id] ?? 0),
      min: Number(p.min_stock),
      freq: compulsoryDaysText(p.compulsory_days),
      active: p.is_active ? 'sí' : 'no',
      order: p.count_order,
    });
  }

  return workbook.xlsx.writeBuffer();
}
