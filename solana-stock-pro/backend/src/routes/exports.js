import { Router } from 'express';
import { requireAuth } from '../middleware/auth.js';
import { requireAdmin } from '../middleware/roles.js';
import { buildCountsWorkbook } from '../services/countExport.js';

const router = Router();

router.post('/counts.xlsx', requireAuth, requireAdmin, async (_req, res, next) => {
  try {
    const buffer = await buildCountsWorkbook();
    const stamp = new Date().toISOString().slice(0, 10);
    res.setHeader(
      'Content-Type',
      'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
    );
    res.setHeader('Content-Disposition', `attachment; filename="solana-conteos-${stamp}.xlsx"`);
    res.send(Buffer.from(buffer));
  } catch (e) {
    next(e);
  }
});

export default router;
