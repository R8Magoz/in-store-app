import { Router } from 'express';
import { requireAuth } from '../middleware/auth.js';
import { requireAdmin } from '../middleware/roles.js';
import {
  buildOrderPlan,
  buildOrderResumen,
  getOrder,
  listOrders,
} from '../services/orders.js';

const router = Router();

const PEDIDOS_DISABLED =
  'Los pedidos están deshabilitados. Usa el resumen de pedido para copiar la lista al proveedor.';

router.use(requireAuth, requireAdmin);

router.get('/resumen', async (_req, res, next) => {
  try {
    const resumen = await buildOrderResumen();
    res.json(resumen);
  } catch (e) {
    next(e);
  }
});

/** Kept temporarily for compatibility; UI uses /resumen. */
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

router.post('/', (_req, res) => {
  res.status(410).json({ error: PEDIDOS_DISABLED });
});

router.post('/:id/receive', (_req, res) => {
  res.status(410).json({ error: PEDIDOS_DISABLED });
});

router.post('/:id/reopen', (_req, res) => {
  res.status(410).json({ error: PEDIDOS_DISABLED });
});

router.post('/:id/cancel', (_req, res) => {
  res.status(410).json({ error: PEDIDOS_DISABLED });
});

export default router;
