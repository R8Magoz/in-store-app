/**
 * The daily email: content (from the database) and rendering (pure).
 *
 * The content is built once, rendered to HTML and text, and stored as a snapshot with
 * its email_log row, so the Admin list and the Panel's Registro show it as it was.
 * All values are formatted to strings when built, so a snapshot never changes later.
 */
import { pool } from '../db.js';
import { latestRegisteredCte } from './stock.js';
import { buildSupplierOrders, loadPanelData } from './panel.js';
import {
  STOCK_STATUS_COLOURS,
  STOCK_STATUS_LABELS,
  VALOR_INUSUAL_COLOUR,
  isValorInusual,
  stockStatus,
} from './stockLevel.js';
import { madridDayKey } from './dailyEmailSchedule.js';

const MADRID = 'Europe/Madrid';
export const SNAPSHOT_VERSION = 1;
/** "Próximos" names at most this many suppliers, then "y N más". */
export const IDLE_SUPPLIERS_SHOWN = 4;

export function appUrl() {
  const raw = process.env.APP_URL || process.env.CORS_ORIGIN || 'http://localhost:5173';
  return String(raw).split(',')[0].trim().replace(/\/$/, '');
}

export function fmtNum(n) {
  return new Intl.NumberFormat('es-ES', { maximumFractionDigits: 3 }).format(Number(n) || 0);
}

function withUnit(n, unit) {
  return unit ? `${fmtNum(n)} ${unit}` : fmtNum(n);
}

/** "jueves 10 de diciembre" in Europe/Madrid. */
export function madridLongDay(at) {
  const date = new Date(at);
  const weekday = new Intl.DateTimeFormat('es-ES', { timeZone: MADRID, weekday: 'long' }).format(date);
  const day = new Intl.DateTimeFormat('es-ES', { timeZone: MADRID, day: 'numeric' }).format(date);
  const month = new Intl.DateTimeFormat('es-ES', { timeZone: MADRID, month: 'long' }).format(date);
  return `${weekday} ${day} de ${month}`;
}

/** "21:40" in Europe/Madrid. */
export function madridTime(at) {
  return new Intl.DateTimeFormat('es-ES', {
    timeZone: MADRID,
    hour: '2-digit',
    minute: '2-digit',
    hourCycle: 'h23',
  }).format(new Date(at));
}

/** Spanish count + noun: plural(1, 'pedido pendiente', 'pedidos pendientes'). */
export function plural(n, one, many) {
  return `${n} ${n === 1 ? one : many}`;
}

/**
 * Content of the daily count email for one closed session.
 * @param {string} sessionId
 * @param {{ correction?: boolean }} [opts]
 */
export async function buildCountEmailContent(sessionId, { correction = false, now = new Date() } = {}, client = pool) {
  const { rows: sessions } = await client.query(
    `SELECT id, revision, started_at, submitted_at, closed_at, counted_by_name, turno
     FROM count_sessions WHERE id = $1`,
    [sessionId],
  );
  const session = sessions[0];
  if (!session) throw new Error('Sesión de conteo no encontrada');
  const submittedAt = session.submitted_at || session.closed_at || session.started_at;

  // Latest registered value per product as of this count, plus the previous value
  // (before this count) for the products counted in it, for "Valor inusual".
  const { rows } = await client.query(
    `WITH ${latestRegisteredCte('$1')}
     SELECT p.id, p.name, p.min_stock::float8 AS min_stock, p.max_stock::float8 AS max_stock,
            u.abrev AS unit, latest.counted_qty::float8 AS qty,
            (latest.session_id = $1) AS counted_here,
            prev.counted_qty::float8 AS prev_qty
     FROM latest
     JOIN products p ON p.id = latest.product_id AND p.is_active = TRUE
     LEFT JOIN units u ON u.id = p.unit_base_id
     LEFT JOIN LATERAL (
       SELECT cl.counted_qty
       FROM count_lines cl
       JOIN count_sessions cs ON cs.id = cl.session_id
       WHERE cl.product_id = p.id AND cl.reviewed = TRUE AND cs.status = 'cerrado'
         AND cs.id <> $1
         AND COALESCE(cs.submitted_at, cs.closed_at) < $2
       ORDER BY COALESCE(cs.submitted_at, cs.closed_at) DESC
       LIMIT 1
     ) prev ON TRUE
     ORDER BY p.name ASC`,
    [sessionId, submittedAt],
  );

  const enRotura = [];
  let casiMinimo = 0;
  const encimaMaximo = [];
  const inusual = [];
  let counted = 0;
  for (const r of rows) {
    if (r.counted_here) counted += 1;
    const status = stockStatus(r.qty, r.min_stock, r.max_stock);
    if (status === 'en_rotura') {
      enRotura.push({ product: r.name, stock: withUnit(r.qty, r.unit), minimo: withUnit(r.min_stock, r.unit) });
    } else if (status === 'casi_minimo') {
      casiMinimo += 1;
    } else if (status === 'encima_maximo') {
      encimaMaximo.push({ product: r.name, stock: withUnit(r.qty, r.unit), maximo: withUnit(r.max_stock, r.unit) });
    }
    if (r.counted_here && isValorInusual(r.qty, r.prev_qty)) {
      inusual.push({ product: r.name, antes: withUnit(r.prev_qty, r.unit), ahora: withUnit(r.qty, r.unit) });
    }
  }

  // Order tables: the Panel's suggested order (services/panel.js), one table per supplier.
  const orders = buildSupplierOrders(await loadPanelData(now), now);
  const suppliers = orders.pending.map((o) => ({
    name: o.name,
    lastHecho: o.lastHechoEmail,
    deadline: o.deadlineText,
    how: o.howText,
    lines: o.rows.map((r) => ({ product: r.name, stock: r.stockText, pedir: r.sugeridoText })),
  }));
  // Next suppliers with nothing to order, soonest first; Hecho ones are already ordered.
  const idleAll = orders.idle.map((o) => (o.deadlineShort ? `${o.name} (${o.deadlineShort})` : o.name));
  const idleSuppliers = idleAll.slice(0, IDLE_SUPPLIERS_SHOWN);
  const idleMore = idleAll.length - idleSuppliers.length;

  return {
    kind: correction ? 'count_correction' : 'count_summary',
    day: madridDayKey(session.started_at),
    dayLabel: madridLongDay(session.started_at),
    // A midday count is named in the subject and title ("Conteo de mediodía del …").
    turno: session.turno || null,
    sessionId: session.id,
    revision: session.revision,
    countedBy: session.counted_by_name || 'Sin nombre',
    submittedAt: new Date(submittedAt).toISOString(),
    submittedDay: madridLongDay(submittedAt),
    submittedTime: madridTime(submittedAt),
    totals: {
      counted,
      enRotura: enRotura.length,
      casiMinimo,
      encimaMaximo: encimaMaximo.length,
      inusual: inusual.length,
      pedidos: suppliers.length,
    },
    review: { enRotura, encimaMaximo, inusual },
    suppliers,
    idleSuppliers,
    idleMore,
    panelUrl: `${appUrl()}/admin/control`,
  };
}

/** Content of the "no count" email for a Madrid day. */
export async function buildNoCountContent(now, client = pool) {
  const day = madridDayKey(now);
  const { rows } = await client.query(
    `SELECT cs.id, cs.started_at, u.full_name AS started_by_name,
            (SELECT COUNT(*)::int FROM count_lines cl
              WHERE cl.session_id = cs.id AND cl.reviewed = TRUE) AS saved,
            (SELECT COUNT(*)::int FROM products p WHERE p.is_active = TRUE) AS total
     FROM count_sessions cs
     LEFT JOIN users u ON u.id = cs.started_by
     WHERE cs.status = 'abierto'
     ORDER BY cs.started_at DESC
     LIMIT 1`,
  );
  const open = rows[0]
    ? {
        startedTime: madridTime(rows[0].started_at),
        startedDay: madridDayKey(rows[0].started_at),
        by: rows[0].started_by_name || null,
        saved: rows[0].saved,
        total: rows[0].total,
      }
    : null;
  // Two-count day with only the midday count sent: say so.
  const { rows: midday } = await client.query(
    `SELECT COALESCE(first_submitted_at, submitted_at) AS sent_at FROM count_sessions
     WHERE status = 'cerrado' AND submitted_at IS NOT NULL AND turno = 'mediodia'
       AND (started_at AT TIME ZONE 'Europe/Madrid')::date = $1::date
     ORDER BY sent_at DESC LIMIT 1`,
    [day],
  );
  return {
    kind: 'no_count',
    day,
    dayLabel: madridLongDay(now),
    middayLine: midday[0] ? noCountMiddayLine(madridTime(midday[0].sent_at)) : null,
    open,
    panelUrl: `${appUrl()}/admin/control`,
  };
}

/* ------------------------------------------------------------------ rendering */
// Layout follows the approved "Email diario" artboard. Inline styles only (email clients);
// colours are the brand and status tokens from docs/BRAND.md.

export function escapeHtml(s) {
  return String(s)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

const INK = '#1F1F1F';
const MUTED = '#5C5A55';
const BORDER = '#E5E0D8';
const HARINA = '#F3F2EC';
const HEAD_BG = '#F9F8F4';
const TEJA = '#BC575D';
const FONT = 'font-family:-apple-system,BlinkMacSystemFont,Segoe UI,Roboto,Helvetica,Arial,sans-serif';
export const FOOTER_TEXT =
  'Este email también queda guardado tal como se envió, en Admin, Conteos y email, Últimos envíos.';

/** "A, B y C". */
export function joinY(items) {
  if (items.length <= 1) return items.join('');
  return `${items.slice(0, -1).join(', ')} y ${items[items.length - 1]}`;
}

/** "Conteo del jueves 10 de diciembre", or "Conteo de mediodía del …" for a midday count. */
export function countName(c) {
  return `${c.turno === 'mediodia' ? 'Conteo de mediodía' : 'Conteo'} del ${c.dayLabel}`;
}

export function countSubject(c) {
  const base = `${countName(c)}: ${c.totals.enRotura} en rotura, ${plural(c.totals.pedidos, 'pedido pendiente', 'pedidos pendientes')}`;
  return c.kind === 'count_correction' ? `Corrección del ${base.charAt(0).toLowerCase()}${base.slice(1)}` : base;
}

export function noCountSubject() {
  return 'Hoy no se ha enviado el conteo';
}

/** Two-count day, only the midday count sent: "No se ha enviado el conteo de noche. El de mediodía sí, a las 15:47." */
export function noCountMiddayLine(time) {
  return `No se ha enviado el conteo de noche. El de mediodía sí, a las ${time}.`;
}

/** "Enviado a las 21:48 por Ana. 72 productos contados: 6 en rotura, 4 casi en el mínimo, 1 por encima del máximo." */
export function headerLine(c) {
  const t = c.totals;
  const parts = [`${t.enRotura} en rotura`];
  if (t.casiMinimo > 0) parts.push(`${t.casiMinimo} casi en el mínimo`);
  if (t.encimaMaximo > 0) parts.push(`${t.encimaMaximo} por encima del máximo`);
  return (
    `Enviado a las ${c.submittedTime} por ${c.countedBy}. ` +
    `${plural(t.counted, 'producto contado', 'productos contados')}: ${joinY(parts)}.`
  );
}

export function idleLine(c) {
  if (!c.idleSuppliers.length) return null;
  const more = c.idleMore || 0;
  const names = more > 0
    ? `${c.idleSuppliers.join(', ')} y ${plural(more, 'proveedor más', 'proveedores más')}`
    : joinY(c.idleSuppliers);
  return `Próximos: ${names}, nada que pedir.`;
}

export function openLine(open) {
  if (!open) return null;
  const by = open.by ? ` por ${open.by}` : '';
  return `Conteo sin enviar: empezado a las ${open.startedTime}${by}, ${open.saved} de ${open.total} productos.`;
}

function reviewRows(c) {
  const { enRotura, encimaMaximo, inusual } = c.review;
  const rows = [];
  if (enRotura.length) {
    rows.push({ label: STOCK_STATUS_LABELS.en_rotura, colour: STOCK_STATUS_COLOURS.en_rotura, text: enRotura.map((r) => r.product).join(', ') });
  }
  if (encimaMaximo.length) {
    rows.push({ label: STOCK_STATUS_LABELS.encima_maximo, colour: STOCK_STATUS_COLOURS.encima_maximo, text: encimaMaximo.map((r) => r.product).join(', ') });
  }
  if (inusual.length) {
    rows.push({ label: 'Valor inusual', colour: VALOR_INUSUAL_COLOUR, text: inusual.map((r) => `${r.product}, de ${r.antes} a ${r.ahora}`).join('; ') });
  }
  return rows;
}

/** "10 Tarrinas de 500 g": a number stays with the word after it when a cell wraps (as in the app). */
export function keepQtyTogether(text) {
  return String(text).replace(/(\d(?:[\d.,]*\d)?) (?=\S)/g, '$1\u00a0');
}

// Narrow screens (the email must fit 320px): less padding around the card and in the table cells.
// `!important` is needed to beat the inline styles; email clients without media queries keep them.
const NARROW_STYLE =
  '<style>@media only screen and (max-width:480px){' +
  '.sol-outer{padding:12px 0 !important}' +
  '.sol-card{padding:20px 12px !important;border-radius:0 !important;border-left:0 !important;border-right:0 !important}' +
  '.sol-cell{padding:8px 6px !important}' +
  '}</style>';

function shell(inner, panelUrl) {
  return (
    NARROW_STYLE +
    `<div class="sol-outer" style="${FONT};color:${INK};background:${HARINA};padding:24px 12px">` +
    `<div class="sol-card" style="max-width:620px;margin:0 auto;background:#FFFFFF;border:1px solid ${BORDER};border-radius:11px;padding:28px 24px">` +
    `<img src="${escapeHtml(`${appUrl()}/logo.png`)}" alt="Solana" height="32" style="display:block;height:32px;width:auto;margin:0 0 20px" />` +
    inner +
    `<p style="margin:28px 0 0"><a href="${escapeHtml(panelUrl)}" ` +
    `style="display:inline-block;background:${TEJA};color:#FFFFFF;text-decoration:none;font-weight:700;` +
    `padding:13px 22px;border-radius:7px;font-size:16px">Abrir Control de stock</a></p>` +
    `</div>` +
    `<p style="max-width:620px;margin:16px auto 0;font-size:13px;color:${MUTED}">${escapeHtml(FOOTER_TEXT)}</p>` +
    `</div>`
  );
}

/** @returns {{ subject: string, text: string, html: string }} */
export function renderCountEmail(c) {
  const subject = countSubject(c);
  const review = reviewRows(c);
  const idle = idleLine(c);
  const name = countName(c);
  const title = c.kind === 'count_correction' ? `Corrección del ${name.charAt(0).toLowerCase()}${name.slice(1)}` : name;

  // Text version: the same content.
  const t = [title, headerLine(c), ''];
  if (review.length) {
    t.push('A revisar');
    review.forEach((r) => t.push(`${r.label}: ${r.text}`));
    t.push('');
  }
  for (const s of c.suppliers) {
    t.push(s.lastHecho ? `${s.name}. ${s.lastHecho}` : s.name);
    const info = [s.deadline, s.how].filter(Boolean).join(' ');
    if (info) t.push(info);
    s.lines.forEach((l) => t.push(`${l.product}: stock ${l.stock}, pedir ${l.pedir}`));
    t.push('');
  }
  if (idle) t.push(idle, '');
  t.push(`Abrir Control de stock: ${c.panelUrl}`, '', FOOTER_TEXT);
  const text = `${t.join('\n')}\n`;

  const h = [];
  h.push(`<h1 style="margin:0 0 8px;font-size:26px;line-height:1.25;font-weight:700">${escapeHtml(title)}</h1>`);
  h.push(`<p style="margin:0;font-size:16px;line-height:1.45;color:${MUTED}">${escapeHtml(headerLine(c))}</p>`);
  if (review.length) {
    h.push(`<h2 style="margin:24px 0 8px;font-size:19px;font-weight:700">A revisar</h2>`);
    review.forEach((r) =>
      h.push(
        `<p style="margin:0 0 8px;font-size:16px;line-height:1.45">` +
          `<strong style="color:${r.colour}">${escapeHtml(r.label)}</strong> ${escapeHtml(r.text)}</p>`,
      ),
    );
  }
  for (const s of c.suppliers) {
    h.push(
      `<h2 style="margin:24px 0 4px;font-size:19px;font-weight:700">${escapeHtml(s.name)}` +
        (s.lastHecho
          ? ` <span style="font-size:14px;font-weight:600;color:${VALOR_INUSUAL_COLOUR}">${escapeHtml(s.lastHecho)}</span>`
          : '') +
        `</h2>`,
    );
    const info = [s.deadline, s.how].filter(Boolean).join(' ');
    h.push(info ? `<p style="margin:0 0 8px;font-size:15px;font-weight:700;line-height:1.4">${escapeHtml(info)}</p>` : '<div style="height:4px"></div>');
    const th = (label, align) =>
      `<th class="sol-cell" style="text-align:${align};padding:9px 10px;background:${HEAD_BG};border-bottom:1px solid ${BORDER};font-size:14px;font-weight:600;color:${MUTED}">${label}</th>`;
    // Stock stays on one line; Pedir may wrap, each number kept with its unit.
    const td = (value, align, { bold = false, nowrap = false } = {}) =>
      `<td class="sol-cell" style="text-align:${align};padding:10px;border-bottom:1px solid ${BORDER};font-size:16px;${nowrap ? 'white-space:nowrap;' : ''}${bold ? 'font-weight:700;' : ''}">${escapeHtml(keepQtyTogether(value))}</td>`;
    h.push(
      `<table role="presentation" cellpadding="0" cellspacing="0" style="width:100%;border-collapse:collapse">` +
        `<thead><tr>${th('Producto', 'left')}${th('Stock', 'right')}${th('Pedir', 'right')}</tr></thead><tbody>` +
        s.lines.map((l) => `<tr>${td(l.product, 'left')}${td(l.stock, 'right', { nowrap: true })}${td(l.pedir, 'right', { bold: true })}</tr>`).join('') +
        `</tbody></table>`,
    );
  }
  if (idle) h.push(`<p style="margin:20px 0 0;font-size:15px;line-height:1.45;color:${MUTED}">${escapeHtml(idle)}</p>`);

  return { subject, text, html: shell(h.join(''), c.panelUrl) };
}

/** @returns {{ subject: string, text: string, html: string }} */
export function renderNoCountEmail(c) {
  const subject = noCountSubject();
  const open = openLine(c.open);
  const t = [subject, c.dayLabel];
  if (c.middayLine) t.push('', c.middayLine);
  if (open) t.push('', open);
  t.push('', `Abrir Control de stock: ${c.panelUrl}`, '', FOOTER_TEXT);
  const inner =
    `<h1 style="margin:0 0 8px;font-size:26px;line-height:1.25;font-weight:700">${escapeHtml(subject)}</h1>` +
    `<p style="margin:0;font-size:16px;color:${MUTED}">${escapeHtml(c.dayLabel)}</p>` +
    (c.middayLine ? `<p style="margin:16px 0 0;font-size:16px;line-height:1.45">${escapeHtml(c.middayLine)}</p>` : '') +
    (open ? `<p style="margin:16px 0 0;font-size:16px;line-height:1.45">${escapeHtml(open)}</p>` : '');
  return { subject, text: `${t.join('\n')}\n`, html: shell(inner, c.panelUrl) };
}
