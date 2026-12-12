import { Router } from 'express';
import { pool } from '../db.js';
import { requireAuth } from '../middleware/auth.js';
import { effectiveRole, requireAdmin } from '../middleware/roles.js';
import { actorUserId } from '../middleware/elevation.js';
import { ACTIONS, writeAudit } from '../services/audit.js';
import {
  cancelCountSession,
  closeCountSession,
  getStock,
  insertMovement,
  listStockProducts,
  reopenCountSession,
  submitCountSession,
  abandonAndStartToday,
  applyDiscardedCorrection,
  isFromPreviousMadridDay,
  listUnsentCorrections,
  madridDayKey,
  madridIsoWeekday,
  sentTurnsOn,
  sessionDueProgress,
} from '../services/stock.js';
import { isTwoCountDay, loadConteosSettings, turnForStart, turnHasCompulsory } from '../services/turnos.js';

const router = Router();

const MERMA_REASONS = new Set(['caducado', 'roto', 'error de preparación', 'otro']);
const ADMIN_MOVEMENT_TYPES = new Set(['inicial', 'entrada', 'salida_manual']);

router.get('/', requireAuth, async (req, res, next) => {
  try {
    const q = String(req.query.q || '').trim();
    const familyId = req.query.familyId ? String(req.query.familyId) : null;
    const products = await listStockProducts({ q, familyId });
    res.json({ products });
  } catch (e) {
    next(e);
  }
});

router.post('/merma', requireAuth, async (req, res, next) => {
  const client = await pool.connect();
  try {
    const productId = req.body?.productId;
    const qty = Number(req.body?.quantity);
    const reasonKey = String(req.body?.reason || '').trim().toLowerCase();
    const reasonText =
      req.body?.reasonText != null ? String(req.body.reasonText).trim() : '';

    if (!productId) return res.status(400).json({ error: 'El producto es obligatorio' });
    if (!(qty > 0)) return res.status(400).json({ error: 'La cantidad de merma debe ser mayor que 0' });
    if (!MERMA_REASONS.has(reasonKey)) {
      return res.status(400).json({ error: 'El motivo de merma no es válido' });
    }
    if (reasonKey === 'otro' && !reasonText) {
      return res.status(400).json({ error: 'Describe el motivo de la merma' });
    }

    const reason = reasonKey === 'otro' ? `otro: ${reasonText}` : reasonKey;

    await client.query('BEGIN');
    const movement = await insertMovement(client, {
      productId,
      quantity: -Math.abs(qty),
      type: 'merma',
      reason,
      createdBy: actorUserId(req),
    });
    await writeAudit({
      actorUserId: actorUserId(req),
      action: ACTIONS.STOCK_MERMA,
      entityType: 'stock_movement',
      entityId: movement.id,
      metadata: { productId, quantity: movement.quantity, reason },
      req,
    });
    await client.query('COMMIT');
    const stock = await getStock([productId]);
    res.status(201).json({ movement, quantity: stock[0]?.quantity ?? 0 });
  } catch (e) {
    await client.query('ROLLBACK');
    if (e.status) return res.status(e.status).json({ error: e.message });
    if (e.code === '23503') return res.status(400).json({ error: 'Producto no válido' });
    next(e);
  } finally {
    client.release();
  }
});

router.post('/movements', requireAuth, requireAdmin, async (req, res, next) => {
  const client = await pool.connect();
  try {
    const productId = req.body?.productId;
    const type = String(req.body?.type || '').trim();
    const reason = String(req.body?.reason || '').trim();
    let qty = Number(req.body?.quantity);

    if (!productId) return res.status(400).json({ error: 'El producto es obligatorio' });
    if (!ADMIN_MOVEMENT_TYPES.has(type)) {
      return res.status(400).json({ error: 'Tipo de movimiento no permitido' });
    }
    if (!reason) return res.status(400).json({ error: 'El motivo es obligatorio' });
    if (!Number.isFinite(qty) || qty === 0) {
      return res.status(400).json({ error: 'La cantidad no puede ser cero' });
    }
    if (type === 'salida_manual') qty = -Math.abs(qty);
    if (type === 'entrada' || type === 'inicial') qty = Math.abs(qty);

    await client.query('BEGIN');
    const movement = await insertMovement(client, {
      productId,
      quantity: qty,
      type,
      reason,
      createdBy: actorUserId(req),
    });
    await writeAudit({
      actorUserId: actorUserId(req),
      action: ACTIONS.STOCK_MOVEMENT,
      entityType: 'stock_movement',
      entityId: movement.id,
      metadata: { productId, quantity: movement.quantity, type, reason },
      req,
    });
    await client.query('COMMIT');
    const stock = await getStock([productId]);
    res.status(201).json({ movement, quantity: stock[0]?.quantity ?? 0 });
  } catch (e) {
    await client.query('ROLLBACK');
    if (e.status) return res.status(e.status).json({ error: e.message });
    if (e.code === '23503') return res.status(400).json({ error: 'Producto no válido' });
    next(e);
  } finally {
    client.release();
  }
});

// ─── Count sessions ──────────────────────────────────────────────────────────

// ─── Count sessions ──────────────────────────────────────────────────────────

router.get('/counts/sessions', requireAuth, async (req, res, next) => {
  try {
    // One status or a comma list (Historial: cerrado,abandonado).
    const statuses = req.query.status
      ? String(req.query.status).split(',').map((v) => v.trim()).filter(Boolean)
      : [];
    const params = [];
    let sql = `SELECT cs.id, cs.status, cs.started_at AS "startedAt", cs.closed_at AS "closedAt",
                      cs.notes, cs.started_by AS "startedBy", cs.closed_by AS "closedBy",
                      cs.submitted_at AS "submittedAt", cs.email_due_at AS "emailDueAt",
                      cs.first_submitted_at AS "firstSubmittedAt",
                      cs.revision, cs.counted_by_name AS "countedByName",
                      cs.counted_by_employee_id AS "countedByEmployeeId",
                      cs.turno,
                      u.full_name AS "startedByName",
                      closer.full_name AS "closedByName",
                      (SELECT COUNT(*)::int FROM count_lines cl WHERE cl.session_id = cs.id AND cl.reviewed = TRUE) AS "lineCount",
                      (SELECT COUNT(*)::int FROM count_lines cl
                         JOIN products p ON p.id = cl.product_id
                        WHERE cl.session_id = cs.id AND cl.reviewed = TRUE
                          AND p.min_stock > 0 AND cl.counted_qty < p.min_stock) AS "belowMinCount",
                      (SELECT COUNT(*)::int FROM count_corrections cc
                        WHERE cc.session_id = cs.id) AS "correctionCount",
                      -- Optional products saved in this count (from the snapshot; NULL for older counts).
                      CASE WHEN cs.compulsory_product_ids IS NULL THEN NULL ELSE
                        (SELECT COUNT(*)::int FROM count_lines cl
                          WHERE cl.session_id = cs.id AND cl.reviewed = TRUE
                            AND NOT (cl.product_id = ANY (cs.compulsory_product_ids)))
                      END AS "optionalCount"
               FROM count_sessions cs
               LEFT JOIN users u ON u.id = cs.started_by
               LEFT JOIN users closer ON closer.id = cs.closed_by
               WHERE 1=1`;
    if (statuses.length) {
      params.push(statuses);
      sql += ` AND cs.status = ANY($${params.length}::text[])`;
    }
    // Historial: newest first by the time a count was first sent (a correction never moves it);
    // an abandoned count was never sent and sorts by when it was started.
    sql += ` ORDER BY CASE WHEN cs.status = 'abandonado' THEN cs.started_at
                           ELSE COALESCE(cs.first_submitted_at, cs.submitted_at, cs.started_at) END DESC
             LIMIT 100`;
    const { rows } = await pool.query(sql, params);
    res.json({ sessions: rows });
  } catch (e) {
    next(e);
  }
});

/**
 * Today's counts for the Conteo cards: whether today has two counts, the settings it needs
 * (times, compulsory at midday) and the turns already sent, with who and when.
 */
router.get('/counts/today', requireAuth, async (_req, res, next) => {
  try {
    const conteos = await loadConteosSettings();
    const twoCounts = isTwoCountDay(conteos, madridIsoWeekday());
    const sent = twoCounts ? await sentTurnsOn(madridDayKey()) : [];
    res.json({
      today: {
        twoCounts,
        mediodiaDesde: conteos.mediodiaDesde,
        nocheDesde: conteos.nocheDesde,
        obligatoriosMediodia: conteos.obligatoriosMediodia,
        sent,
      },
    });
  } catch (e) {
    next(e);
  }
});

router.get('/counts/sessions/open', requireAuth, async (_req, res, next) => {
  try {
    const { rows } = await pool.query(
      `SELECT id, status, started_at AS "startedAt", notes, started_by AS "startedBy",
              submitted_at AS "submittedAt", email_due_at AS "emailDueAt", revision,
              counted_by_name AS "countedByName",
              counted_by_employee_id AS "countedByEmployeeId", turno
       FROM count_sessions WHERE status = 'abierto' LIMIT 1`,
    );
    const open = rows[0];
    if (!open) return res.json({ session: null });
    // Madrid day of the session, whether it is older than today, and progress
    // against the products due on that day and turn ("19 de 81 productos").
    const progress = await sessionDueProgress(open.id, open.startedAt, pool, open.turno);
    const conteos = await loadConteosSettings();
    // Sent then reopened: corrections not sent yet (shown before discarding them).
    const unsentCorrections = open.submittedAt ? await listUnsentCorrections(open.id) : [];
    res.json({
      session: {
        ...open,
        sessionDate: madridDayKey(open.startedAt),
        isPreviousDay: isFromPreviousMadridDay(open.startedAt),
        dueCount: progress.dueCount,
        reviewedCount: progress.reviewedCount,
        // Midday with "Solo en el conteo de noche": every product is optional.
        allOptional: !turnHasCompulsory(conteos, open.turno),
        unsentCorrections,
      },
    });
  } catch (e) {
    next(e);
  }
});

router.get('/counts/sessions/:id', requireAuth, async (req, res, next) => {
  try {
    const { rows: sessions } = await pool.query(
      `SELECT id, status, started_at AS "startedAt", closed_at AS "closedAt",
              notes, started_by AS "startedBy", closed_by AS "closedBy",
              submitted_at AS "submittedAt", email_due_at AS "emailDueAt", revision,
              first_submitted_at AS "firstSubmittedAt",
              counted_by_name AS "countedByName",
              counted_by_employee_id AS "countedByEmployeeId",
              compulsory_product_ids AS "compulsoryProductIds", turno
       FROM count_sessions WHERE id = $1`,
      [req.params.id],
    );
    if (!sessions[0]) return res.status(404).json({ error: 'Sesión de conteo no encontrada' });

    const { rows: lines } = await pool.query(
      `SELECT cl.id, cl.product_id AS "productId", p.name AS "productName",
              p.family_id AS "familyId", f.name AS "familyName",
              u.abrev AS "unitAbrev",
              p.min_stock::float8 AS "minStock",
              p.max_stock::float8 AS "maxStock",
              cl.counted_qty::float8 AS "countedQty",
              cl.note, cl.counted_at AS "countedAt",
              cl.reviewed,
              cl.reviewed_at AS "reviewedAt",
              cl.reopened_at AS "reopenedAt",
              cl.expected_qty::float8 AS "expectedQtyStored"
       FROM count_lines cl
       JOIN products p ON p.id = cl.product_id
       LEFT JOIN families f ON f.id = p.family_id
       LEFT JOIN units u ON u.id = p.unit_base_id
       WHERE cl.session_id = $1
       ORDER BY f.sort_order ASC NULLS LAST, p.name ASC`,
      [req.params.id],
    );

    const { rows: corrections } = await pool.query(
      `SELECT cc.id, cc.product_id AS "productId", p.name AS "productName",
              u.abrev AS "unitAbrev",
              cc.old_qty::float8 AS "oldQty", cc.new_qty::float8 AS "newQty",
              cc.employee_name AS "employeeName",
              cc.created_at AS "createdAt"
       FROM count_corrections cc
       JOIN products p ON p.id = cc.product_id
       LEFT JOIN units u ON u.id = p.unit_base_id
       WHERE cc.session_id = $1
       ORDER BY cc.created_at ASC`,
      [req.params.id],
    );

    const { rows: discardedCorrections } = await pool.query(
      `SELECT dc.id, dc.product_id AS "productId", p.name AS "productName",
              u.abrev AS "unitAbrev",
              dc.sent_qty::float8 AS "sentQty", dc.discarded_qty::float8 AS "discardedQty",
              dc.applied_at AS "appliedAt", dc.created_at AS "createdAt"
       FROM count_discarded_corrections dc
       JOIN products p ON p.id = dc.product_id
       LEFT JOIN units u ON u.id = p.unit_base_id
       WHERE dc.session_id = $1
       ORDER BY p.name ASC`,
      [req.params.id],
    );

    const stockRows = await getStock(lines.map((l) => l.productId));
    const stockById = Object.fromEntries(stockRows.map((s) => [s.productId, s.quantity]));
    const enriched = lines.map((l) => {
      const live = Number(stockById[l.productId] ?? 0);
      const expectedQty = l.expectedQtyStored != null ? Number(l.expectedQtyStored) : live;
      const { expectedQtyStored: _stored, ...rest } = l;
      // Compulsory per the snapshot taken when the count was sent (null while still open).
      const snapshot = sessions[0].compulsoryProductIds;
      return {
        ...rest,
        expectedQty,
        diff: Number(l.countedQty) - expectedQty,
        compulsory: Array.isArray(snapshot) ? snapshot.includes(l.productId) : null,
      };
    });

    res.json({ session: sessions[0], lines: enriched, corrections, discardedCorrections });
  } catch (e) {
    next(e);
  }
});

router.post('/counts/sessions', requireAuth, async (req, res, next) => {
  try {
    const notes = req.body?.notes != null ? String(req.body.notes).trim() || null : null;
    // The turn is fixed now, from today's settings (null on a one-count day).
    const asked = req.body?.turno ? String(req.body.turno) : null;
    const conteos = await loadConteosSettings();
    const sent = (await sentTurnsOn(madridDayKey())).map((r) => r.turno);
    const turn = turnForStart(conteos, madridIsoWeekday(), asked, sent);
    if (turn.error) return res.status(turn.status).json({ error: turn.error });
    const { rows } = await pool.query(
      `INSERT INTO count_sessions (started_by, notes, turno)
       VALUES ($1, $2, $3)
       RETURNING id, status, started_at AS "startedAt", notes, started_by AS "startedBy", turno`,
      [actorUserId(req), notes, turn.turno],
    );
    await writeAudit({
      actorUserId: actorUserId(req),
      action: ACTIONS.COUNT_SESSION_STARTED,
      entityType: 'count_session',
      entityId: rows[0].id,
      req,
    });
    res.status(201).json({ session: rows[0] });
  } catch (e) {
    if (e.code === '23505') {
      return res.status(409).json({ error: 'Ya hay una sesión de conteo abierta' });
    }
    next(e);
  }
});

router.put('/counts/sessions/:id/lines', requireAuth, async (req, res, next) => {
  let client;
  try {
    client = await pool.connect();
    await client.query('BEGIN');
    // Same row lock as close, so a reopen cannot land between the review check and the adjustments.
    const { rows: sessions } = await client.query(
      `SELECT id, status FROM count_sessions WHERE id = $1 FOR UPDATE`,
      [req.params.id],
    );
    if (!sessions[0]) {
      await client.query('ROLLBACK');
      return res.status(404).json({ error: 'Sesión de conteo no encontrada' });
    }
    if (sessions[0].status !== 'abierto') {
      await client.query('ROLLBACK');
      return res.status(409).json({ error: 'La sesión de conteo no está abierta' });
    }

    const productId = req.body?.productId;
    const rawQty = req.body?.countedQty;
    const note = req.body?.note != null ? String(req.body.note).trim() || null : null;
    const reviewed = req.body?.reviewed === false ? false : true;
    if (!productId) {
      await client.query('ROLLBACK');
      return res.status(400).json({ error: 'El producto es obligatorio' });
    }

    let countedQty = Number(
      typeof rawQty === 'string' ? String(rawQty).replace(',', '.') : rawQty,
    );
    if (!Number.isFinite(countedQty) || countedQty < 0) {
      await client.query('ROLLBACK');
      return res.status(400).json({ error: 'La cantidad contada no es válida' });
    }

    const { rows } = await client.query(
      `INSERT INTO count_lines (
         session_id, product_id, counted_qty, counted_by, note, counted_at,
         reviewed, reviewed_at, reopened_at
       )
       VALUES ($1, $2, $3, $4, $5, now(), $6, CASE WHEN $6 THEN now() ELSE NULL END, CASE WHEN $6 THEN NULL ELSE now() END)
       ON CONFLICT (session_id, product_id) DO UPDATE SET
         counted_qty = EXCLUDED.counted_qty,
         counted_by = EXCLUDED.counted_by,
         note = COALESCE(EXCLUDED.note, count_lines.note),
         counted_at = now(),
         reviewed = EXCLUDED.reviewed,
         reviewed_at = CASE WHEN EXCLUDED.reviewed THEN now() ELSE count_lines.reviewed_at END,
         reopened_at = CASE WHEN EXCLUDED.reviewed THEN NULL ELSE now() END
       RETURNING id, product_id AS "productId", counted_qty::float8 AS "countedQty",
                 note, counted_at AS "countedAt", reviewed,
                 reviewed_at AS "reviewedAt", reopened_at AS "reopenedAt"`,
      [req.params.id, productId, countedQty, actorUserId(req), note, reviewed],
    );

    await client.query('COMMIT');
    res.json({ line: rows[0] });
  } catch (e) {
    if (client) await client.query('ROLLBACK').catch(() => {});
    if (e.code === '23503') return res.status(400).json({ error: 'Producto no válido' });
    next(e);
  } finally {
    client?.release();
  }
});

router.post('/counts/sessions/:id/close', requireAuth, async (req, res, next) => {
  try {
    const allowPartial = req.body?.allowPartial === true;
    if (allowPartial && effectiveRole(req) !== 'admin') {
      return res.status(403).json({ error: 'Solo un administrador puede cerrar un conteo incompleto' });
    }
    const result = await closeCountSession(req.params.id, actorUserId(req), { allowPartial });
    await writeAudit({
      actorUserId: actorUserId(req),
      action: ACTIONS.COUNT_SESSION_CLOSED,
      entityType: 'count_session',
      entityId: req.params.id,
      metadata: { movementCount: result.movements.length },
      req,
    });
    res.json(result);
  } catch (e) {
    if (e.status) return res.status(e.status).json({ error: e.message });
    next(e);
  }
});

router.post('/counts/sessions/:id/submit', requireAuth, async (req, res, next) => {
  try {
    const employeeId = req.body?.employeeId ? String(req.body.employeeId) : null;
    const result = await submitCountSession(req.params.id, actorUserId(req), { employeeId });
    // Do not email immediately — email_due_at is now()+15m; WP5 cron honors it.
    await writeAudit({
      actorUserId: actorUserId(req),
      action: ACTIONS.COUNT_SESSION_CLOSED,
      entityType: 'count_session',
      entityId: req.params.id,
      metadata: {
        movementCount: result.movements.length,
        correctionCount: result.corrections.length,
        firstSubmit: result.firstSubmit,
        countedByName: result.session.countedByName,
      },
      req,
    });
    res.json(result);
  } catch (e) {
    if (e.status) return res.status(e.status).json({ error: e.message });
    next(e);
  }
});

router.post('/counts/sessions/:id/reopen', requireAuth, async (req, res, next) => {
  try {
    const result = await reopenCountSession(req.params.id, actorUserId(req), {
      isAdmin: effectiveRole(req) === 'admin',
    });
    res.json(result);
  } catch (e) {
    if (e.status) return res.status(e.status).json({ error: e.message });
    next(e);
  }
});

/** "Empezar el conteo de hoy": abandon an open session from a previous day and start today's. */
router.post('/counts/sessions/:id/abandon', requireAuth, async (req, res, next) => {
  try {
    const result = await abandonAndStartToday(req.params.id, actorUserId(req), {
      discardCorrections: req.body?.discardCorrections === true,
    });
    await writeAudit({
      actorUserId: actorUserId(req),
      action:
        result.previous.status === 'cerrado'
          ? ACTIONS.COUNT_SESSION_RESTORED_AS_SENT
          : ACTIONS.COUNT_SESSION_ABANDONED,
      entityType: 'count_session',
      entityId: result.previous.id,
      metadata: { newSessionId: result.session.id, discardedCorrections: result.discarded.length },
      req,
    });
    await writeAudit({
      actorUserId: actorUserId(req),
      action: ACTIONS.COUNT_SESSION_STARTED,
      entityType: 'count_session',
      entityId: result.session.id,
      req,
    });
    res.status(201).json(result);
  } catch (e) {
    if (e.status) return res.status(e.status).json({ error: e.message });
    if (e.code === '23505') {
      return res.status(409).json({ error: 'Ya hay una sesión de conteo abierta' });
    }
    next(e);
  }
});

/** Admin: apply a correction that was discarded when the count was closed back as sent. */
router.post(
  '/counts/sessions/:id/discarded-corrections/:correctionId/apply',
  requireAuth,
  requireAdmin,
  async (req, res, next) => {
    try {
      const result = await applyDiscardedCorrection(req.params.id, req.params.correctionId, actorUserId(req));
      await writeAudit({
        actorUserId: actorUserId(req),
        action: ACTIONS.COUNT_DISCARDED_CORRECTION_APPLIED,
        entityType: 'count_session',
        entityId: req.params.id,
        metadata: { correctionId: req.params.correctionId, productId: result.correction.productId },
        req,
      });
      res.json(result);
    } catch (e) {
      if (e.status) return res.status(e.status).json({ error: e.message });
      next(e);
    }
  },
);

router.post('/counts/sessions/:id/cancel', requireAuth, requireAdmin, async (req, res, next) => {
  try {
    const session = await cancelCountSession(req.params.id, actorUserId(req));
    await writeAudit({
      actorUserId: actorUserId(req),
      action: ACTIONS.COUNT_SESSION_CANCELLED,
      entityType: 'count_session',
      entityId: session.id,
      req,
    });
    res.json({ session });
  } catch (e) {
    if (e.status) return res.status(e.status).json({ error: e.message });
    next(e);
  }
});

router.get('/:productId/movements', requireAuth, async (req, res, next) => {
  try {
    const limit = Math.min(Math.max(parseInt(String(req.query.limit || '50'), 10) || 50, 1), 200);
    const offset = Math.max(parseInt(String(req.query.offset || '0'), 10) || 0, 0);
    const { rows: product } = await pool.query(
      `SELECT id, name FROM products WHERE id = $1`,
      [req.params.productId],
    );
    if (!product[0]) return res.status(404).json({ error: 'Producto no encontrado' });

    const { rows } = await pool.query(
      `SELECT id, product_id AS "productId", quantity::float8 AS quantity, type, reason,
              ref_type AS "refType", ref_id AS "refId",
              occurred_at AS "occurredAt", created_at AS "createdAt", created_by AS "createdBy"
       FROM stock_movements
       WHERE product_id = $1
       ORDER BY occurred_at DESC, created_at DESC
       LIMIT $2 OFFSET $3`,
      [req.params.productId, limit, offset],
    );
    const stock = await getStock([req.params.productId]);
    res.json({
      product: product[0],
      quantity: stock[0]?.quantity ?? 0,
      movements: rows,
    });
  } catch (e) {
    next(e);
  }
});

export default router;
