import { stockStatus } from './stockLevel.js';
import { pool } from '../db.js';
import { noteCountClosed, noteLowStock } from './notifications.js';
import { isTwoCountDay, loadConteosSettings, nextTurn, sentTurnError, turnHasCompulsory } from './turnos.js';

const MOVEMENT_TYPES = new Set([
  'inicial',
  'conteo_ajuste',
  'merma',
  'entrada',
  'salida_manual',
  'consumo_receta',
]);

export { MOVEMENT_TYPES };

/**
 * Read derived stock from product_stock view — the only stock read path.
 * @param {string[]=} productIds
 * @param {import('pg').Pool|import('pg').PoolClient=} client
 */
export async function getStock(productIds, client = pool) {
  if (Array.isArray(productIds) && productIds.length === 0) return [];
  if (Array.isArray(productIds) && productIds.length > 0) {
    const { rows } = await client.query(
      `SELECT product_id AS "productId",
              quantity::float8 AS quantity,
              last_movement_at AS "lastMovementAt"
       FROM product_stock
       WHERE product_id = ANY($1::uuid[])`,
      [productIds],
    );
    return rows;
  }
  const { rows } = await client.query(
    `SELECT product_id AS "productId",
            quantity::float8 AS quantity,
            last_movement_at AS "lastMovementAt"
     FROM product_stock`,
  );
  return rows;
}

/**
 * Append a stock movement. Never updates/deletes existing rows.
 * @param {import('pg').PoolClient} client
 */
export async function insertMovement(
  client,
  {
    productId,
    quantity,
    type,
    reason = null,
    refType = null,
    refId = null,
    occurredAt = null,
    createdBy = null,
  },
) {
  if (!productId) {
    throw Object.assign(new Error('El producto es obligatorio'), { status: 400 });
  }
  if (!MOVEMENT_TYPES.has(type)) {
    throw Object.assign(new Error('Tipo de movimiento no válido'), { status: 400 });
  }
  const qty = Number(quantity);
  if (!Number.isFinite(qty) || qty === 0) {
    throw Object.assign(new Error('La cantidad del movimiento no puede ser cero'), { status: 400 });
  }

  const { rows } = await client.query(
    `INSERT INTO stock_movements (
       product_id, quantity, type, reason, ref_type, ref_id, occurred_at, created_by
     ) VALUES ($1, $2, $3, $4, $5, $6, COALESCE($7::timestamptz, now()), $8)
     RETURNING id, product_id AS "productId", quantity::float8 AS quantity, type,
               reason, ref_type AS "refType", ref_id AS "refId",
               occurred_at AS "occurredAt", created_at AS "createdAt"`,
    [productId, qty, type, reason, refType, refId, occurredAt, createdBy],
  );
  await noteLowStock(client, productId);
  return rows[0];
}


/**
 * List active products with derived stock and badge status.
 */
export async function listStockProducts({ q = '', familyId = null } = {}) {
  const params = [];
  let sql = `SELECT p.id, p.name, p.family_id AS "familyId", f.name AS "familyName",
                    f.color_token AS "familyColorToken",
                    p.unit_base_id AS "unitBaseId", u.name AS "unitName", u.abrev AS "unitAbrev",
                    COALESCE(u.count_step, 1)::float8 AS "unitCountStep",
                    p.min_stock::float8 AS "minStock",
                    p.max_stock::float8 AS "maxStock",
                    p.img_url AS "imgUrl",
                    p.compulsory_days AS "compulsoryDays",
                    p.count_order AS "countOrder",
                    COALESCE(ps.quantity, 0)::float8 AS quantity,
                    lastc.counted_qty AS "lastCountedQty",
                    lastc.closed_at AS "lastCountedAt",
                    ps.last_movement_at AS "lastMovementAt",
                    pref.purchase_format AS "preferredPurchaseFormat",
                    pref.supplier_id AS "preferredSupplierId",
                    pref.supplier_name AS "preferredSupplierName"
             FROM products p
             LEFT JOIN families f ON f.id = p.family_id
             LEFT JOIN units u ON u.id = p.unit_base_id
             LEFT JOIN product_stock ps ON ps.product_id = p.id
             LEFT JOIN LATERAL (
               SELECT ps2.purchase_format, ps2.supplier_id, s.name AS supplier_name
               FROM product_suppliers ps2
               JOIN suppliers s ON s.id = ps2.supplier_id
               WHERE ps2.product_id = p.id AND ps2.is_preferred = TRUE
               LIMIT 1
             ) pref ON TRUE
             LEFT JOIN LATERAL (
               SELECT cl.counted_qty::float8 AS counted_qty, cs.closed_at
               FROM count_lines cl
               JOIN count_sessions cs ON cs.id = cl.session_id
               WHERE cl.product_id = p.id AND cs.status = 'cerrado' AND cl.reviewed = TRUE
               ORDER BY COALESCE(cs.submitted_at, cs.closed_at) DESC NULLS LAST, cl.counted_at DESC
               LIMIT 1
             ) lastc ON TRUE
             WHERE p.is_active = TRUE`;
  if (q) {
    params.push(`%${q}%`);
    sql += ` AND p.name ILIKE $${params.length}`;
  }
  if (familyId) {
    params.push(familyId);
    sql += ` AND p.family_id = $${params.length}`;
  }
  sql += ` ORDER BY p.count_order ASC, f.sort_order ASC NULLS LAST, p.name ASC`;
  const { rows } = await pool.query(sql, params);
  return rows.map((r) => ({
    ...r,
    compulsoryDays: (r.compulsoryDays || []).map(Number),
    countOrder: r.countOrder != null ? Number(r.countOrder) : 0,
    status: stockStatus(r.quantity, r.minStock, r.maxStock),
  }));
}

/** Madrid calendar weekday 0=Sun … 6=Sat (see madridIsoWeekday for compulsory days). */
export function madridWeekday(at = new Date()) {
  const weekday = new Intl.DateTimeFormat('en-US', {
    timeZone: 'Europe/Madrid',
    weekday: 'short',
  }).format(at);
  const map = { Sun: 0, Mon: 1, Tue: 2, Wed: 3, Thu: 4, Fri: 5, Sat: 6 };
  return map[weekday] ?? 0;
}

/**
 * SQL CTE `latest`: the latest registered (saved) count value per product, whichever sent
 * count it came from. Columns: product_id, counted_qty, session_id, count_started_at.
 * With `asOfSessionParam` (e.g. '$1'): values as known when that session was sent; its own
 * lines win over older counts. Unsaved optional products have no line, so they never count as 0.
 */
export function latestRegisteredCte(asOfSessionParam = null) {
  const p = asOfSessionParam;
  const scope = p
    ? `(cs.id = ${p} OR (cs.status = 'cerrado' AND COALESCE(cs.submitted_at, cs.closed_at) <=
         (SELECT COALESCE(x.submitted_at, x.closed_at, now()) FROM count_sessions x WHERE x.id = ${p})))`
    : `cs.status = 'cerrado'`;
  const thisFirst = p ? `(cs.id = ${p}) DESC, ` : '';
  return `latest AS (
    SELECT DISTINCT ON (cl.product_id)
           cl.product_id, cl.counted_qty, cl.session_id, cs.started_at AS count_started_at
    FROM count_lines cl
    JOIN count_sessions cs ON cs.id = cl.session_id
    WHERE cl.reviewed = TRUE AND ${scope}
    ORDER BY cl.product_id, ${thisFirst}COALESCE(cs.submitted_at, cs.closed_at) DESC NULLS LAST, cl.counted_at DESC
  )`;
}

/** ISO weekday in Europe/Madrid: 1 = lunes ... 7 = domingo (matches products.compulsory_days). */
export function madridIsoWeekday(at = new Date()) {
  const d = madridWeekday(at);
  return d === 0 ? 7 : d;
}

/** Whether a product is compulsory on an ISO weekday (otherwise it is optional that day). */
export function isCompulsoryOn(product, isoWeekday = madridIsoWeekday()) {
  return (product.compulsoryDays || []).map(Number).includes(Number(isoWeekday));
}

/** Compulsory products for an ISO weekday that are not saved (reviewed) in the session. */
function pendingCompulsorySql(sessionParam, isoWeekdayParam) {
  return `SELECT p.id
          FROM products p
          WHERE p.is_active = TRUE
            AND ${isoWeekdayParam}::smallint = ANY (p.compulsory_days)
            AND NOT EXISTS (
              SELECT 1 FROM count_lines cl
              WHERE cl.session_id = ${sessionParam} AND cl.product_id = p.id AND cl.reviewed = TRUE
            )
          LIMIT 1`;
}

/** Ids of active products compulsory on the session's Madrid day and turn (snapshot stored on send). */
async function compulsoryProductIds(client, startedAt, turno = null) {
  if (!turnHasCompulsory(await loadConteosSettings(client), turno)) return [];
  const { rows } = await client.query(
    `SELECT id FROM products WHERE is_active = TRUE AND $1::smallint = ANY (compulsory_days)`,
    [madridIsoWeekday(new Date(startedAt))],
  );
  return rows.map((r) => r.id);
}

/**
 * Close an open count session: FOR UPDATE, compute diffs vs current stock, append conteo_ajuste.
 */
export async function closeCountSession(sessionId, actorUserId, options = {}) {
  const allowPartial = options.allowPartial === true;
  const dueToday = options.dueToday === true;
  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    const { rows: sessions } = await client.query(
      `SELECT id, status, revision, submitted_at, started_at, turno
       FROM count_sessions WHERE id = $1 FOR UPDATE`,
      [sessionId],
    );
    if (!sessions[0]) {
      throw Object.assign(new Error('Sesión de conteo no encontrada'), { status: 404 });
    }
    if (sessions[0].status !== 'abierto') {
      throw Object.assign(new Error('La sesión de conteo ya no está abierta'), { status: 409 });
    }
    if (options.submit) await assertTurnNotSent(client, sessions[0]);

    if (!allowPartial) {
      if (dueToday) {
        // Compulsory products for the session's own Madrid day and turn must be saved; optional may be empty.
        const isoDay = madridIsoWeekday(new Date(sessions[0].started_at));
        const hasCompulsory = turnHasCompulsory(await loadConteosSettings(client), sessions[0].turno);
        const { rows: pending } = hasCompulsory
          ? await client.query(pendingCompulsorySql('$1', '$2'), [sessionId, isoDay])
          : { rows: [] };
        if (pending.length > 0) {
          throw Object.assign(new Error('Faltan productos por revisar y confirmar'), { status: 400 });
        }
      } else {
        // Admin close without allowPartial: every active product must be saved.
        const { rows: pending } = await client.query(
          `SELECT p.id
           FROM products p
           WHERE p.is_active = TRUE
             AND NOT EXISTS (
               SELECT 1 FROM count_lines cl
               WHERE cl.session_id = $1 AND cl.product_id = p.id AND cl.reviewed = TRUE
             )
           LIMIT 1`,
          [sessionId],
        );
        if (pending.length > 0) {
          throw Object.assign(new Error('Faltan productos por revisar y confirmar'), { status: 400 });
        }
      }
    }

    const { rows: lines } = await client.query(
      `SELECT cl.product_id, cl.counted_qty::float8 AS counted_qty
       FROM count_lines cl
       WHERE cl.session_id = $1 AND cl.reviewed = TRUE`,
      [sessionId],
    );

    const movements = [];
    for (const line of lines) {
      const stockRows = await getStock([line.product_id], client);
      const current = Number(stockRows[0]?.quantity ?? 0);
      await client.query(
        `UPDATE count_lines SET expected_qty = $1 WHERE session_id = $2 AND product_id = $3`,
        [current, sessionId, line.product_id],
      );
      const counted = Number(line.counted_qty);
      const diff = counted - current;
      if (diff === 0) continue;
      const mov = await insertMovement(client, {
        productId: line.product_id,
        quantity: diff,
        type: 'conteo_ajuste',
        reason: 'Ajuste por cierre de conteo',
        refType: 'count_session',
        refId: sessionId,
        createdBy: actorUserId,
      });
      movements.push(mov);
    }

    // Snapshot of the compulsory set for the session's day (Historial / email stay correct later).
    const snapshot = await compulsoryProductIds(client, sessions[0].started_at, sessions[0].turno);
    await client.query(
      `UPDATE count_sessions
       SET status = 'cerrado', closed_by = $1, closed_at = now(), compulsory_product_ids = $3
       WHERE id = $2`,
      [actorUserId, sessionId, snapshot],
    );
    await noteCountClosed(client, sessionId, movements.length);

    let submittedSession = null;
    if (options.submit) {
      const employeeId = options.submit.employeeId;
      const employeeName = options.submit.employeeName;
      // Always set email_due_at so the worker can build + mark skipped when
      // EMAIL_SENDING_ENABLED is false (delivery gate lives in countEmails/mail).
      const { rows } = await client.query(
        `UPDATE count_sessions
         SET counted_by_employee_id = $1,
             counted_by_name = $2,
             submitted_at = now(),
             first_submitted_at = COALESCE(first_submitted_at, now()),
             -- A midday count never emails: the daily email goes after the night count.
             email_due_at = CASE WHEN turno = 'mediodia' THEN NULL ELSE now() + interval '15 minutes' END,
             email_sent_at = NULL,
             revision = revision + 1
         WHERE id = $3
         RETURNING id, status, revision, submitted_at AS "submittedAt",
                   email_due_at AS "emailDueAt", counted_by_name AS "countedByName",
                   counted_by_employee_id AS "countedByEmployeeId"`,
        [employeeId, employeeName, sessionId],
      );
      await client.query(
        `UPDATE count_lines
         SET submitted_qty = counted_qty
         WHERE session_id = $1 AND reviewed = TRUE`,
        [sessionId],
      );
      submittedSession = rows[0];
    }

    await client.query('COMMIT');
    return { sessionId, movements, session: submittedSession };
  } catch (e) {
    await client.query('ROLLBACK');
    throw e;
  } finally {
    client.release();
  }
}

export async function cancelCountSession(sessionId, actorUserId) {
  const { rows } = await pool.query(
    `UPDATE count_sessions
     SET status = 'cancelado', closed_by = $1, closed_at = now()
     WHERE id = $2 AND status = 'abierto'
     RETURNING id, status`,
    [actorUserId, sessionId],
  );
  if (!rows[0]) {
    throw Object.assign(new Error('Sesión de conteo no encontrada o ya cerrada'), { status: 409 });
  }
  return rows[0];
}

/** Calendar day YYYY-MM-DD in Europe/Madrid. */
export function madridDayKey(at = new Date()) {
  return new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Europe/Madrid',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).format(new Date(at));
}

/** True when the session started on an earlier Madrid day than `now`. */
export function isFromPreviousMadridDay(startedAt, now = new Date()) {
  return madridDayKey(startedAt) < madridDayKey(now);
}

/**
 * Progress for a session against the products due on the session's own Madrid day:
 * { dueCount, reviewedCount } (reviewed = confirmed lines among the due products).
 */
export async function sessionDueProgress(sessionId, startedAt, client = pool, turno = null) {
  if (!turnHasCompulsory(await loadConteosSettings(client), turno)) {
    const { rows } = await client.query(
      `SELECT 0 AS "dueCount", COUNT(*)::int AS "reviewedCount"
       FROM count_lines WHERE session_id = $1 AND reviewed = TRUE`,
      [sessionId],
    );
    return rows[0];
  }
  const isoDay = madridIsoWeekday(new Date(startedAt));
  const { rows } = await client.query(
    `SELECT COUNT(*)::int AS "dueCount",
            COUNT(cl.id)::int AS "reviewedCount"
     FROM products p
     LEFT JOIN count_lines cl
       ON cl.session_id = $1 AND cl.product_id = p.id AND cl.reviewed = TRUE
     WHERE p.is_active = TRUE
       AND $2::smallint = ANY (p.compulsory_days)`,
    [sessionId, isoDay],
  );
  return rows[0];
}

/**
 * Unsent corrections of a sent-then-reopened session: confirmed lines whose value differs
 * from what was last sent. Ordered by product name.
 */
export async function listUnsentCorrections(sessionId, client = pool) {
  const { rows } = await client.query(
    `SELECT cl.product_id AS "productId", p.name AS "productName", u.abrev AS "unitAbrev",
            cl.submitted_qty::float8 AS "sentQty", cl.counted_qty::float8 AS "newQty"
     FROM count_lines cl
     JOIN products p ON p.id = cl.product_id
     LEFT JOIN units u ON u.id = p.unit_base_id
     WHERE cl.session_id = $1
       AND cl.submitted_qty IS NOT NULL
       AND cl.counted_qty <> cl.submitted_qty
     ORDER BY p.name ASC`,
    [sessionId],
  );
  return rows;
}

/**
 * "Empezar el conteo de hoy": close an open session from a previous Madrid day as
 * 'abandonado' (no movements, no email: email_due_at stays NULL) and start today's
 * session, in one transaction.
 */
export async function abandonAndStartToday(sessionId, actorUserId, { discardCorrections = false } = {}) {
  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    const { rows: locked } = await client.query(
      `SELECT id, status, started_at, submitted_at FROM count_sessions WHERE id = $1 FOR UPDATE`,
      [sessionId],
    );
    const old = locked[0];
    if (!old) {
      throw Object.assign(new Error('Sesión de conteo no encontrada'), { status: 404 });
    }
    if (old.status !== 'abierto') {
      throw Object.assign(new Error('La sesión de conteo no está abierta'), { status: 409 });
    }
    if (!isFromPreviousMadridDay(old.started_at)) {
      throw Object.assign(new Error('Este conteo es de hoy: sigue con él'), { status: 409 });
    }
    let previous;
    let discarded = [];
    if (old.submitted_at) {
      // Sent, then reopened for corrections and left open: close it back as sent with the
      // values that were sent. Unsent corrections are stored (Historial), never emailed.
      if (!discardCorrections) {
        throw Object.assign(
          new Error('Confirma que quieres descartar las correcciones sin enviar'),
          { status: 409 },
        );
      }
      discarded = await listUnsentCorrections(sessionId, client);
      for (const c of discarded) {
        await client.query(
          `INSERT INTO count_discarded_corrections
             (session_id, product_id, sent_qty, discarded_qty, created_by, updated_by)
           VALUES ($1, $2, $3, $4, $5, $5)`,
          [sessionId, c.productId, c.sentQty, c.newQty, actorUserId],
        );
      }
      await client.query(
        `UPDATE count_lines
         SET counted_qty = submitted_qty, reviewed = TRUE,
             reviewed_at = COALESCE(reviewed_at, now()), reopened_at = NULL
         WHERE session_id = $1 AND submitted_qty IS NOT NULL`,
        [sessionId],
      );
      // Lines added after the reopen were never sent: drop them.
      await client.query(
        `DELETE FROM count_lines WHERE session_id = $1 AND submitted_qty IS NULL`,
        [sessionId],
      );
      // Revision and email fields stay as they were, so nothing new is emailed.
      const { rows } = await client.query(
        `UPDATE count_sessions
         SET status = 'cerrado', closed_by = $1, closed_at = submitted_at
         WHERE id = $2
         RETURNING id, status, started_at AS "startedAt", closed_at AS "closedAt"`,
        [actorUserId, sessionId],
      );
      previous = rows[0];
    } else {
      const { rows } = await client.query(
        `UPDATE count_sessions
         SET status = 'abandonado', closed_by = $1, closed_at = now(), email_due_at = NULL
         WHERE id = $2
         RETURNING id, status, started_at AS "startedAt", closed_at AS "closedAt"`,
        [actorUserId, sessionId],
      );
      previous = rows[0];
    }
    // On a two-count day today's count takes the first turn not sent yet.
    const conteos = await loadConteosSettings(client);
    const todayTurno = isTwoCountDay(conteos, madridIsoWeekday())
      ? nextTurn((await sentTurnsOn(madridDayKey(), client)).map((r) => r.turno))
      : null;
    const { rows: startedRows } = await client.query(
      `INSERT INTO count_sessions (started_by, turno)
       VALUES ($1, $2)
       RETURNING id, status, started_at AS "startedAt", notes, started_by AS "startedBy", turno`,
      [actorUserId, todayTurno],
    );
    await client.query('COMMIT');
    return { previous, discarded, session: startedRows[0] };
  } catch (e) {
    await client.query('ROLLBACK');
    throw e;
  } finally {
    client.release();
  }
}

/**
 * Admin "Aplicar corrección" from Historial: applies one discarded correction to a sent
 * count as a normal correction (count_corrections row + delta movement). No email.
 */
export async function applyDiscardedCorrection(sessionId, correctionId, actorUserId) {
  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    const { rows: sessions } = await client.query(
      `SELECT id, status FROM count_sessions WHERE id = $1 FOR UPDATE`,
      [sessionId],
    );
    if (!sessions[0]) {
      throw Object.assign(new Error('Sesión de conteo no encontrada'), { status: 404 });
    }
    if (sessions[0].status !== 'cerrado') {
      throw Object.assign(new Error('Solo se puede aplicar en un conteo enviado'), { status: 409 });
    }
    const { rows: found } = await client.query(
      `SELECT id, product_id, sent_qty::float8 AS sent_qty, discarded_qty::float8 AS discarded_qty, applied_at
       FROM count_discarded_corrections WHERE id = $1 AND session_id = $2 FOR UPDATE`,
      [correctionId, sessionId],
    );
    const dc = found[0];
    if (!dc) {
      throw Object.assign(new Error('Corrección no encontrada'), { status: 404 });
    }
    if (dc.applied_at) {
      throw Object.assign(new Error('Esta corrección ya está aplicada'), { status: 409 });
    }
    const { rows: lineRows } = await client.query(
      `SELECT submitted_qty::float8 AS submitted_qty FROM count_lines
       WHERE session_id = $1 AND product_id = $2 FOR UPDATE`,
      [sessionId, dc.product_id],
    );
    if (!lineRows[0] || Number(lineRows[0].submitted_qty) !== Number(dc.sent_qty)) {
      throw Object.assign(new Error('El valor enviado ha cambiado: revisa el conteo'), { status: 409 });
    }
    const { rows: actor } = await client.query(`SELECT full_name FROM users WHERE id = $1`, [actorUserId]);

    const { rows: corr } = await client.query(
      `INSERT INTO count_corrections (session_id, product_id, old_qty, new_qty, employee_name, created_by)
       VALUES ($1, $2, $3, $4, $5, $6)
       RETURNING id, product_id AS "productId", old_qty::float8 AS "oldQty", new_qty::float8 AS "newQty"`,
      [sessionId, dc.product_id, dc.sent_qty, dc.discarded_qty, actor[0]?.full_name || null, actorUserId],
    );
    const delta = Number(dc.discarded_qty) - Number(dc.sent_qty);
    let movement = null;
    if (delta !== 0) {
      movement = await insertMovement(client, {
        productId: dc.product_id,
        quantity: delta,
        type: 'conteo_ajuste',
        reason: 'Corrección de conteo',
        refType: 'count_session',
        refId: sessionId,
        createdBy: actorUserId,
      });
    }
    await client.query(
      `UPDATE count_lines SET counted_qty = $1, submitted_qty = $1
       WHERE session_id = $2 AND product_id = $3`,
      [dc.discarded_qty, sessionId, dc.product_id],
    );
    await client.query(
      `UPDATE count_discarded_corrections
       SET applied_at = now(), applied_by = $1, updated_at = now(), updated_by = $1
       WHERE id = $2`,
      [actorUserId, correctionId],
    );
    await client.query('COMMIT');
    return { correction: corr[0], movement };
  } catch (e) {
    await client.query('ROLLBACK');
    throw e;
  } finally {
    client.release();
  }
}

function sameMadridDay(isoA, isoB = new Date()) {
  const fmt = new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Europe/Madrid',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  });
  return fmt.format(new Date(isoA)) === fmt.format(new Date(isoB));
}

/**
 * First submit closes the ledger and stamps employee name snapshot.
 * Later submits (after reopen) write count_corrections + delta movements.
 */
/** One sent count per Madrid day and turn: another sent count of the same turn blocks sending. */
async function assertTurnNotSent(client, session) {
  if (!session.turno) return;
  const { rows } = await client.query(
    `SELECT 1 FROM count_sessions
     WHERE id <> $1 AND turno = $2 AND status = 'cerrado' AND submitted_at IS NOT NULL
       AND (started_at AT TIME ZONE 'Europe/Madrid')::date = ($3::timestamptz AT TIME ZONE 'Europe/Madrid')::date
     LIMIT 1`,
    [session.id, session.turno, session.started_at],
  );
  if (rows.length) throw Object.assign(new Error(sentTurnError(session.turno)), { status: 409 });
}

/** Turns sent today (Madrid), with who and when, for the Conteo cards. */
export async function sentTurnsOn(dayKey, client = pool) {
  const { rows } = await client.query(
    `SELECT id, turno, counted_by_name AS "countedByName", submitted_at AS "submittedAt",
            closed_at AS "closedAt", started_at AS "startedAt"
     FROM count_sessions
     WHERE status = 'cerrado' AND submitted_at IS NOT NULL AND turno IS NOT NULL
       AND (started_at AT TIME ZONE 'Europe/Madrid')::date = $1::date
     ORDER BY submitted_at ASC`,
    [dayKey],
  );
  return rows;
}

export async function submitCountSession(sessionId, actorUserId, { employeeId }) {
  if (!employeeId) {
    throw Object.assign(new Error('Elige quién ha hecho el conteo'), { status: 400 });
  }
  const { rows: empRows } = await pool.query(
    `SELECT id, name, is_active FROM employees WHERE id = $1`,
    [employeeId],
  );
  const employee = empRows[0];
  if (!employee || !employee.is_active) {
    throw Object.assign(new Error('Empleado no válido'), { status: 400 });
  }

  const { rows: sessionRows } = await pool.query(
    `SELECT id, status, submitted_at, revision
     FROM count_sessions WHERE id = $1`,
    [sessionId],
  );
  const session = sessionRows[0];
  if (!session) {
    throw Object.assign(new Error('Sesión de conteo no encontrada'), { status: 404 });
  }
  if (session.status !== 'abierto') {
    throw Object.assign(new Error('La sesión de conteo no está abierta'), { status: 409 });
  }

  const firstSubmit = !session.submitted_at;

  if (firstSubmit) {
    // Closure + name snapshot + submitted_qty baseline are one transaction.
    const result = await closeCountSession(sessionId, actorUserId, {
      dueToday: true,
      submit: { employeeId, employeeName: employee.name },
    });
    return {
      session: result.session,
      movements: result.movements,
      corrections: [],
      firstSubmit: true,
    };
  }

  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    const { rows: locked } = await client.query(
      `SELECT id, status, revision, started_at, turno FROM count_sessions WHERE id = $1 FOR UPDATE`,
      [sessionId],
    );
    if (!locked[0] || locked[0].status !== 'abierto') {
      throw Object.assign(new Error('La sesión de conteo no está abierta'), { status: 409 });
    }
    await assertTurnNotSent(client, locked[0]);

    const isoDay = madridIsoWeekday(new Date(locked[0].started_at));
    const hasCompulsory = turnHasCompulsory(await loadConteosSettings(client), locked[0].turno);
    const { rows: pending } = hasCompulsory
      ? await client.query(pendingCompulsorySql('$1', '$2'), [sessionId, isoDay])
      : { rows: [] };
    if (pending.length > 0) {
      throw Object.assign(new Error('Faltan productos por revisar y confirmar'), { status: 400 });
    }

    const { rows: lines } = await client.query(
      `SELECT product_id AS "productId",
              counted_qty::float8 AS "countedQty",
              submitted_qty::float8 AS "submittedQty"
       FROM count_lines
       WHERE session_id = $1 AND reviewed = TRUE`,
      [sessionId],
    );

    const corrections = [];
    const movements = [];
    for (const line of lines) {
      const newQty = Number(line.countedQty);
      const oldQty = line.submittedQty != null ? Number(line.submittedQty) : newQty;
      if (oldQty === newQty) continue;

      const { rows: corrRows } = await client.query(
        `INSERT INTO count_corrections (
           session_id, product_id, old_qty, new_qty, employee_id, employee_name, created_by
         ) VALUES ($1, $2, $3, $4, $5, $6, $7)
         RETURNING id, product_id AS "productId", old_qty::float8 AS "oldQty",
                   new_qty::float8 AS "newQty", employee_name AS "employeeName"`,
        [sessionId, line.productId, oldQty, newQty, employeeId, employee.name, actorUserId],
      );
      corrections.push(corrRows[0]);

      const delta = newQty - oldQty;
      if (delta !== 0) {
        const mov = await insertMovement(client, {
          productId: line.productId,
          quantity: delta,
          type: 'conteo_ajuste',
          reason: 'Corrección de conteo',
          refType: 'count_session',
          refId: sessionId,
          createdBy: actorUserId,
        });
        movements.push(mov);
      }

      await client.query(
        `UPDATE count_lines SET submitted_qty = $1 WHERE session_id = $2 AND product_id = $3`,
        [newQty, sessionId, line.productId],
      );
    }

    const { rows } = await client.query(
      `UPDATE count_sessions
       SET status = 'cerrado',
           closed_by = $1,
           closed_at = now(),
           counted_by_employee_id = $2,
           counted_by_name = $3,
           submitted_at = now(),
           first_submitted_at = COALESCE(first_submitted_at, now()),
           email_due_at = CASE WHEN turno = 'mediodia' THEN NULL ELSE now() + interval '15 minutes' END,
           email_sent_at = NULL,
           revision = revision + 1
       WHERE id = $4
       RETURNING id, status, revision, submitted_at AS "submittedAt",
                 email_due_at AS "emailDueAt", counted_by_name AS "countedByName",
                 counted_by_employee_id AS "countedByEmployeeId"`,
      [actorUserId, employeeId, employee.name, sessionId],
    );

    await noteCountClosed(client, sessionId, movements.length);
    await client.query('COMMIT');
    return { session: rows[0], movements, corrections, firstSubmit: false };
  } catch (e) {
    await client.query('ROLLBACK');
    throw e;
  } finally {
    client.release();
  }
}

export async function reopenCountSession(sessionId, actorUserId, { isAdmin = false } = {}) {
  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    const { rows: sessions } = await client.query(
      `SELECT id, status, closed_at, submitted_at
       FROM count_sessions WHERE id = $1 FOR UPDATE`,
      [sessionId],
    );
    const session = sessions[0];
    if (!session) {
      throw Object.assign(new Error('Sesión de conteo no encontrada'), { status: 404 });
    }
    if (session.status !== 'cerrado') {
      throw Object.assign(new Error('Solo se puede reabrir un conteo cerrado'), { status: 409 });
    }
    if (!session.closed_at || (!isAdmin && !sameMadridDay(session.closed_at))) {
      throw Object.assign(
        new Error('Solo un administrador puede reabrir un conteo de otro día'),
        { status: 403 },
      );
    }

    const { rows: openRows } = await client.query(
      `SELECT id FROM count_sessions WHERE status = 'abierto' LIMIT 1`,
    );
    if (openRows[0]) {
      throw Object.assign(new Error('Ya hay una sesión de conteo abierta'), { status: 409 });
    }

    const { rows } = await client.query(
      `UPDATE count_sessions
       SET status = 'abierto', closed_at = NULL, closed_by = NULL
       WHERE id = $1
       RETURNING id, status, started_at AS "startedAt", closed_at AS "closedAt",
                 submitted_at AS "submittedAt", revision,
                 counted_by_name AS "countedByName",
                 counted_by_employee_id AS "countedByEmployeeId",
                 email_due_at AS "emailDueAt"`,
      [sessionId],
    );
    await client.query('COMMIT');
    return { session: rows[0] };
  } catch (e) {
    await client.query('ROLLBACK');
    throw e;
  } finally {
    client.release();
  }
}
