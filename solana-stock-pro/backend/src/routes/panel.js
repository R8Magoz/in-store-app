import { Router } from 'express';
import { pool } from '../db.js';
import { config } from '../config.js';
import { requireAuth } from '../middleware/auth.js';
import { requireAdmin } from '../middleware/roles.js';
import { actorUserId } from '../middleware/elevation.js';
import { buildPanel, buildRegistro } from '../services/panel.js';
import { hechoDeliveryDate } from '../services/panelRules.js';
import { madridDayKey } from '../services/dailyEmailSchedule.js';

const router = Router();
const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const DAY_RE = /^\d{4}-\d{2}-\d{2}$/;

/** Server time; tests may pass ?now= only in AUTH_TEST_MODE (read at call time, as tests set it late). */
function nowFor(req) {
  const raw = req.query?.now || req.body?.now;
  const testMode = config.authTestMode || process.env.AUTH_TEST_MODE === 'true';
  if (testMode && process.env.NODE_ENV !== 'production' && raw) {
    const d = new Date(String(raw));
    if (!Number.isNaN(d.getTime())) return d;
  }
  return new Date();
}

router.use(requireAuth, requireAdmin);

router.get('/', async (req, res, next) => {
  try {
    res.json({ panel: await buildPanel({ now: nowFor(req) }) });
  } catch (e) {
    next(e);
  }
});

router.get('/registro', async (req, res, next) => {
  try {
    const before = req.query.before ? String(req.query.before) : null;
    if (before && !DAY_RE.test(before)) return res.status(400).json({ error: 'Fecha no válida' });
    res.json({ registro: await buildRegistro(nowFor(req), before) });
  } catch (e) {
    next(e);
  }
});

/** "Hecho": someone ordered from this supplier. Stores who, when and the expected delivery; no quantities. */
router.post('/suppliers/:id/hecho', async (req, res, next) => {
  try {
    if (!UUID_RE.test(req.params.id)) return res.status(404).json({ error: 'Proveedor no encontrado' });
    const { rows } = await pool.query(
      `SELECT id, delivery_days, lead_days, cutoff_time::text AS cutoff_time
       FROM suppliers WHERE id = $1 AND is_active = TRUE`,
      [req.params.id],
    );
    const s = rows[0];
    if (!s) return res.status(404).json({ error: 'Proveedor no encontrado' });
    const now = nowFor(req);
    const today = madridDayKey(now);
    const { rows: open } = await pool.query(
      `SELECT 1 FROM supplier_orders_done WHERE supplier_id = $1 AND delivery_date >= $2::date LIMIT 1`,
      [s.id, today],
    );
    if (open[0]) return res.status(409).json({ error: 'Este pedido ya está marcado como hecho' });
    const deliveryDate = hechoDeliveryDate(
      { deliveryDays: (s.delivery_days || []).map(Number), leadDays: s.lead_days, cutoffTime: s.cutoff_time },
      now,
    );
    const actor = actorUserId(req);
    const { rows: users } = await pool.query(`SELECT full_name, email FROM users WHERE id = $1`, [actor]);
    const name = users[0]?.full_name?.trim() || users[0]?.email || 'Sin nombre';
    const { rows: created } = await pool.query(
      `INSERT INTO supplier_orders_done (supplier_id, done_by, done_by_name, done_at, delivery_date)
       VALUES ($1, $2, $3, $4, $5::date)
       RETURNING id, to_char(delivery_date, 'YYYY-MM-DD') AS "deliveryDate", done_at AS "doneAt"`,
      [s.id, actor, name, now.toISOString(), deliveryDate],
    );
    res.status(201).json({ hecho: created[0] });
  } catch (e) {
    next(e);
  }
});

/** Deshacer: removes the record, until the delivery date. */
router.delete('/hecho/:id', async (req, res, next) => {
  try {
    if (!UUID_RE.test(req.params.id)) return res.status(404).json({ error: 'No encontrado' });
    const today = madridDayKey(nowFor(req));
    const { rows } = await pool.query(
      `SELECT id, to_char(delivery_date, 'YYYY-MM-DD') AS day FROM supplier_orders_done WHERE id = $1`,
      [req.params.id],
    );
    if (!rows[0]) return res.status(404).json({ error: 'No encontrado' });
    if (rows[0].day < today) {
      return res.status(409).json({ error: 'La entrega ya pasó; no se puede deshacer' });
    }
    await pool.query(`DELETE FROM supplier_orders_done WHERE id = $1`, [req.params.id]);
    res.json({ ok: true });
  } catch (e) {
    next(e);
  }
});

export default router;
