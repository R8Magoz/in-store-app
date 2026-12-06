import { Router } from 'express';
import { pool } from '../db.js';
import { requireAuth } from '../middleware/auth.js';
import { requireAdmin } from '../middleware/roles.js';
import { actorUserId } from '../middleware/elevation.js';
import { ACTIONS, writeAudit } from '../services/audit.js';
import {
  buildOrderPlan,
  cancelOrder,
  createOrder,
  getOrder,
  listOrders,
  receiveOrder,
  reopenOrder,
} from '../services/orders.js';

const router = Router();

router.use(requireAuth, requireAdmin);

router.get('/plan', async (_req, res, next) => {
  try {
    const plan = await buildOrderPlan();
    res.json(plan);
  } catch (e) {
    next(e);
  }
});

router.get('/', async (_req, res, next) => {
  try {
    const orders = await listOrders();
    res.json({ orders });
  } catch (e) {
    next(e);
  }
});

router.get('/:id', async (req, res, next) => {
  try {
    const order = await getOrder(req.params.id);
    if (!order) return res.status(404).json({ error: 'Pedido no encontrado' });
    res.json({ order });
  } catch (e) {
    next(e);
  }
});

router.post('/', async (req, res, next) => {
  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    const order = await createOrder(client, {
      supplierId: req.body?.supplierId,
      notes: req.body?.notes,
      lines: req.body?.lines,
      createdBy: actorUserId(req),
    });
    await client.query('COMMIT');
    await writeAudit({
      actorUserId: actorUserId(req),
      action: ACTIONS.ORDER_CREATED,
      entityType: 'purchase_order',
      entityId: order.id,
      metadata: { supplierId: order.supplierId, total: order.total, lineCount: order.lineCount },
      req,
    });
    res.status(201).json({ order });
  } catch (e) {
    try {
      await client.query('ROLLBACK');
    } catch {
      /* already aborted */
    }
    if (e.status) return res.status(e.status).json({ error: e.message });
    next(e);
  } finally {
    client.release();
  }
});

router.post('/:id/receive', async (req, res, next) => {
  try {
    const result = await receiveOrder(req.params.id, actorUserId(req));
    await writeAudit({
      actorUserId: actorUserId(req),
      action: ACTIONS.ORDER_RECEIVED,
      entityType: 'purchase_order',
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

router.post('/:id/reopen', async (req, res, next) => {
  try {
    const result = await reopenOrder(req.params.id, actorUserId(req));
    await writeAudit({
      actorUserId: actorUserId(req),
      action: ACTIONS.ORDER_REOPENED,
      entityType: 'purchase_order',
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

router.post('/:id/cancel', async (req, res, next) => {
  try {
    const order = await cancelOrder(req.params.id, actorUserId(req));
    await writeAudit({
      actorUserId: actorUserId(req),
      action: ACTIONS.ORDER_CANCELLED,
      entityType: 'purchase_order',
      entityId: order.id,
      req,
    });
    res.json({ order });
  } catch (e) {
    if (e.status) return res.status(e.status).json({ error: e.message });
    next(e);
  }
});

export default router;
