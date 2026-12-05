import { Router } from 'express';
import { pool } from '../db.js';
import { requireAuth } from '../middleware/auth.js';
import { requireAdmin } from '../middleware/roles.js';
import { deliverPendingEmails } from '../services/notifications.js';

const router = Router();

function mapRow(row) {
  return {
    id: row.id,
    kind: row.kind,
    productId: row.product_id,
    sessionId: row.session_id,
    title: row.title,
    body: row.body,
    readAt: row.read_at,
    createdAt: row.created_at,
  };
}

router.get('/', requireAuth, requireAdmin, async (_req, res, next) => {
  try {
    await deliverPendingEmails().catch((err) => {
      console.error('No se pudieron enviar las alertas', err);
    });
    const { rows } = await pool.query(
      `SELECT id, kind, product_id, session_id, title, body, read_at, created_at
       FROM notifications
       ORDER BY created_at DESC
       LIMIT 50`,
    );
    const notifications = rows.map(mapRow);
    res.json({
      notifications,
      unread: notifications.filter((n) => !n.readAt).length,
    });
  } catch (e) {
    next(e);
  }
});

router.post('/read-all', requireAuth, requireAdmin, async (_req, res, next) => {
  try {
    await pool.query(`UPDATE notifications SET read_at = now() WHERE read_at IS NULL`);
    res.json({ ok: true });
  } catch (e) {
    next(e);
  }
});

router.post('/:id/read', requireAuth, requireAdmin, async (req, res, next) => {
  try {
    const { rows } = await pool.query(
      `UPDATE notifications SET read_at = COALESCE(read_at, now())
       WHERE id = $1
       RETURNING id, kind, product_id, session_id, title, body, read_at, created_at`,
      [req.params.id],
    );
    if (!rows[0]) return res.status(404).json({ error: 'Aviso no encontrado' });
    res.json({ notification: mapRow(rows[0]) });
  } catch (e) {
    next(e);
  }
});

export default router;
