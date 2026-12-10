import { stockStatus } from './stockLevel.js';
import { pool } from '../db.js';
import { isMadridSummarySunday } from './notifications.js';
import { suggestedPurchaseQty } from './orders.js';
import { latestRegisteredCte, madridDayKey } from './stock.js';
import { isEmailDeliveryEnabled, sendMail } from './mail.js';

const MADRID = 'Europe/Madrid';

export async function recipientEmails(client = pool) {
  const { rows } = await client.query(
    `SELECT email FROM users
     WHERE role = 'admin' AND is_active = TRUE AND receives_alerts = TRUE
     ORDER BY email ASC`,
  );
  return rows.map((row) => String(row.email).trim().toLowerCase()).filter(Boolean);
}

function fmtNum(n) {
  return new Intl.NumberFormat('es-ES', { maximumFractionDigits: 3 }).format(Number(n) || 0);
}

function madridDayLabel(iso) {
  return new Intl.DateTimeFormat('es-ES', {
    timeZone: MADRID,
    weekday: 'long',
    day: 'numeric',
    month: 'long',
    year: 'numeric',
  }).format(new Date(iso));
}

/** "lunes 7" in Europe/Madrid. */
function madridWeekdayDay(iso) {
  const at = new Date(iso);
  const weekday = new Intl.DateTimeFormat('es-ES', { timeZone: MADRID, weekday: 'long' }).format(at);
  const day = new Intl.DateTimeFormat('es-ES', { timeZone: MADRID, day: 'numeric' }).format(at);
  return `${weekday} ${day}`;
}

/**
 * Build product rows for a closed count session email.
 * Values are the latest registered per product as of this count (its own lines win);
 * a product not counted in this count keeps its older value with `registeredAt`.
 * @param {string} sessionId
 * @param {{ fullSummary?: boolean, now?: Date }} [opts]
 */
export async function buildCountEmailRows(sessionId, opts = {}) {
  const fullSummary = opts.fullSummary ?? isMadridSummarySunday(opts.now || new Date());
  const { rows } = await pool.query(
    `WITH ${latestRegisteredCte('$1')}
     SELECT p.id AS product_id, p.name AS product_name, p.min_stock::float8 AS min_stock,
            p.max_stock::float8 AS max_stock,
            u.abrev AS unit_abrev,
            latest.counted_qty::float8 AS counted_qty,
            latest.count_started_at AS registered_at,
            pref.supplier_name,
            pref.conversion_to_base::float8 AS conversion_to_base,
            pref.purchase_multiple::float8 AS purchase_multiple
     FROM latest
     JOIN products p ON p.id = latest.product_id AND p.is_active = TRUE
     LEFT JOIN units u ON u.id = p.unit_base_id
     LEFT JOIN LATERAL (
       SELECT s.name AS supplier_name, ps.conversion_to_base, ps.purchase_multiple
       FROM product_suppliers ps
       JOIN suppliers s ON s.id = ps.supplier_id
       WHERE ps.product_id = p.id AND ps.is_preferred = TRUE
       ORDER BY ps.updated_at DESC NULLS LAST
       LIMIT 1
     ) pref ON TRUE
     ORDER BY p.name ASC`,
    [sessionId],
  );

  const mapped = rows.map((row) => {
    const registrado = Number(row.counted_qty) || 0;
    const minimo = Number(row.min_stock) || 0;
    const shortfallBase = Math.max(0, minimo - registrado);
    const faltan = suggestedPurchaseQty(
      shortfallBase,
      row.conversion_to_base,
      row.purchase_multiple,
    );
    // Same rule as the app (services/stockLevel.js): "below" means En rotura.
    const status = stockStatus(registrado, minimo, row.max_stock);
    const below = status === 'en_rotura';
    return {
      productId: row.product_id,
      productName: row.product_name,
      unitAbrev: row.unit_abrev || '',
      registrado,
      registeredAt: row.registered_at,
      minimo,
      faltan,
      supplierName: row.supplier_name || 'Sin proveedor',
      below,
      status,
    };
  });

  if (fullSummary) return mapped;
  return mapped.filter((r) => r.below);
}

export function renderCountEmail({ session, rows, fullSummary, correction }) {
  const when = madridDayLabel(session.submittedAt || session.closedAt || session.startedAt);
  const who = session.countedByName || 'Sin nombre';
  const kindLabel = correction ? 'Corrección de conteo' : fullSummary ? 'Resumen semanal de conteo' : 'Conteo bajo mínimo';
  const subject = correction
    ? `Corrección de conteo, ${when}`
    : fullSummary
      ? `Resumen de conteo (domingo), ${when}`
      : `Conteo bajo mínimo, ${when}`;

  const header =
    `${kindLabel}\n` +
    `Fecha: ${when}\n` +
    `Quién: ${who}\n` +
    `Revisión: ${session.revision ?? 1}\n`;

  if (rows.length === 0) {
    const text =
      header +
      '\nNingún producto bajo el mínimo en este conteo.\n' +
      (session.lastCountNote || '');
    return {
      subject,
      text,
      html: `<p>${kindLabel}</p><p>Fecha: ${when}<br/>Quién: ${who}</p><p>Ningún producto bajo el mínimo.</p>`,
      kind: correction ? 'count_correction' : 'count_summary',
    };
  }

  const sessionDay = madridDayKey(session.startedAt || session.submittedAt || session.closedAt || new Date());
  const olderNote = (r) =>
    r.registeredAt && madridDayKey(r.registeredAt) < sessionDay
      ? ` (registrado el ${madridWeekdayDay(r.registeredAt)})`
      : '';

  const linesText = rows
    .map((r) => {
      const mark = r.below ? '* ' : '  ';
      return (
        `${mark}${r.productName}${olderNote(r)}: registrado ${fmtNum(r.registrado)}${r.unitAbrev ? ` ${r.unitAbrev}` : ''}` +
        ` | mínimo ${fmtNum(r.minimo)}${r.unitAbrev ? ` ${r.unitAbrev}` : ''}` +
        ` | faltan ${fmtNum(r.faltan)} | proveedor ${r.supplierName}`
      );
    })
    .join('\n');

  const text =
    header +
    '\nProducto | Registrado | Mínimo | Faltan para el mínimo | Proveedor\n' +
    linesText +
    '\n\n(* = bajo el mínimo)\n';

  const tableRows = rows
    .map((r) => {
      const style = r.below ? 'font-weight:700' : 'font-weight:400';
      const star = r.below ? ' *' : '';
      return (
        `<tr style="${style}">` +
        `<td>${escapeHtml(r.productName)}${star}${escapeHtml(olderNote(r))}</td>` +
        `<td>${fmtNum(r.registrado)}${r.unitAbrev ? ` ${escapeHtml(r.unitAbrev)}` : ''}</td>` +
        `<td>${fmtNum(r.minimo)}${r.unitAbrev ? ` ${escapeHtml(r.unitAbrev)}` : ''}</td>` +
        `<td>${fmtNum(r.faltan)}</td>` +
        `<td>${escapeHtml(r.supplierName)}</td>` +
        `</tr>`
      );
    })
    .join('');

  const html =
    `<p><strong>${escapeHtml(kindLabel)}</strong></p>` +
    `<p>Fecha: ${escapeHtml(when)}<br/>Quién: ${escapeHtml(who)}<br/>Revisión: ${session.revision ?? 1}</p>` +
    `<table border="1" cellpadding="6" cellspacing="0" style="border-collapse:collapse;font-family:system-ui,sans-serif;font-size:14px">` +
    `<thead><tr>` +
    `<th>Producto</th><th>Registrado</th><th>Mínimo</th><th>Faltan para el mínimo</th><th>Proveedor</th>` +
    `</tr></thead><tbody>${tableRows}</tbody></table>` +
    `<p style="font-size:12px">* bajo el mínimo (también en negrita).</p>`;

  return {
    subject,
    text,
    html,
    kind: correction ? 'count_correction' : 'count_summary',
  };
}

function escapeHtml(s) {
  return String(s)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

/**
 * Process due count emails (idempotent on email_sent_revision).
 * @param {{ now?: Date }} [opts]
 */
export async function processDueCountEmails(opts = {}) {
  const now = opts.now || new Date();
  const to = await recipientEmails();
  const results = [];

  if (to.length === 0) {
    return { processed: 0, results: [{ skipped: true, reason: 'Sin destinatarios' }] };
  }

  const { rows: due } = await pool.query(
    `SELECT id, status, revision, submitted_at, closed_at, started_at,
            counted_by_name, email_due_at, email_sent_at, email_sent_revision
     FROM count_sessions
     WHERE status = 'cerrado'
       AND email_due_at IS NOT NULL
       AND email_due_at <= $1
       AND (email_sent_revision IS NULL OR email_sent_revision < revision)
     ORDER BY email_due_at ASC
     LIMIT 50`,
    [now.toISOString()],
  );

  for (const row of due) {
    const session = {
      id: row.id,
      revision: row.revision,
      submittedAt: row.submitted_at,
      closedAt: row.closed_at,
      startedAt: row.started_at,
      countedByName: row.counted_by_name,
    };
    // Prefer preserved email_sent_revision; fall back to email_log if it was cleared.
    let correction =
      row.email_sent_revision != null && Number(row.email_sent_revision) < Number(row.revision);
    if (!correction) {
      const prior = await pool.query(
        `SELECT 1 FROM email_log
         WHERE session_id = $1 AND status IN ('sent', 'skipped') AND revision < $2
         LIMIT 1`,
        [session.id, session.revision],
      );
      correction = prior.rowCount > 0;
    }
    const fullSummary = isMadridSummarySunday(now);
    const rows = await buildCountEmailRows(session.id, { fullSummary, now });

    // Weekday with nothing below min → still send a short note only if first submit?
    // Spec: below-min list; Sunday = all. If weekday and no below-min rows, send empty-below note.
    const rendered = renderCountEmail({ session, rows, fullSummary, correction });

    // Build always; deliver only when EMAIL_SENDING_ENABLED + credentials (or mock).
    const deliveryOn = isEmailDeliveryEnabled();
    let send;
    if (!deliveryOn) {
      console.info(
        'Email no enviado (envío desactivado)',
        `Para: ${to.join(', ')}`,
        `| ${rendered.subject}`,
      );
      send = {
        ok: true,
        provider: 'none',
        skipped: true,
        messageId: undefined,
        error: null,
      };
    } else {
      send = await sendMail({
        to,
        subject: rendered.subject,
        text: rendered.text,
        html: rendered.html,
      });
    }

    const logStatus = !send.ok ? 'failed' : send.skipped || !deliveryOn ? 'skipped' : 'sent';

    await pool.query(
      `INSERT INTO email_log (session_id, kind, revision, recipients, subject, provider, provider_message_id, status, error)
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9)`,
      [
        session.id,
        rendered.kind,
        session.revision,
        to,
        rendered.subject,
        send.provider || 'none',
        send.messageId || null,
        logStatus,
        send.error || null,
      ],
    );

    if (!send.ok) {
      results.push({ sessionId: session.id, ok: false, error: send.error });
      break;
    }

    // Mark processed even when delivery is off — so the cron does not retry forever.
    await pool.query(
      `UPDATE count_sessions
       SET email_sent_at = $1, email_sent_revision = revision
       WHERE id = $2`,
      [now.toISOString(), session.id],
    );
    results.push({
      sessionId: session.id,
      ok: true,
      subject: rendered.subject,
      provider: send.provider,
      skipped: logStatus === 'skipped',
    });
  }

  return { processed: results.filter((r) => r.ok).length, results };
}

/**
 * Admin preview: render weekday + Sunday emails for the latest closed count.
 * Does not send anything.
 */
export async function previewLatestCountEmails(opts = {}) {
  const now = opts.now || new Date();
  const to = await recipientEmails();
  const { rows } = await pool.query(
    `SELECT id, status, revision, submitted_at, closed_at, started_at,
            counted_by_name, email_due_at, email_sent_at, email_sent_revision
     FROM count_sessions
     WHERE status = 'cerrado'
     ORDER BY COALESCE(submitted_at, closed_at, started_at) DESC
     LIMIT 1`,
  );
  if (!rows[0]) {
    return {
      sendingEnabled: isEmailDeliveryEnabled(),
      note: 'Los emails están desactivados; esto es lo que se enviaría',
      recipients: to,
      session: null,
      weekday: null,
      sunday: null,
    };
  }
  const row = rows[0];
  const session = {
    id: row.id,
    revision: row.revision,
    submittedAt: row.submitted_at,
    closedAt: row.closed_at,
    startedAt: row.started_at,
    countedByName: row.counted_by_name,
  };
  const weekdayRows = await buildCountEmailRows(session.id, { fullSummary: false, now });
  const sundayRows = await buildCountEmailRows(session.id, { fullSummary: true, now });
  const weekday = renderCountEmail({
    session,
    rows: weekdayRows,
    fullSummary: false,
    correction: false,
  });
  const sunday = renderCountEmail({
    session,
    rows: sundayRows,
    fullSummary: true,
    correction: false,
  });
  return {
    sendingEnabled: isEmailDeliveryEnabled(),
    note: 'Los emails están desactivados; esto es lo que se enviaría',
    recipients: to,
    session: {
      id: session.id,
      revision: session.revision,
      countedByName: session.countedByName,
      submittedAt: session.submittedAt,
      closedAt: session.closedAt,
    },
    weekday: { subject: weekday.subject, text: weekday.text, html: weekday.html, kind: weekday.kind },
    sunday: { subject: sunday.subject, text: sunday.text, html: sunday.html, kind: sunday.kind },
  };
}
