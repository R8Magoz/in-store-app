import { Router } from 'express';
import { requireAuth } from '../middleware/auth.js';
import { requireAdmin } from '../middleware/roles.js';
import { assertExportRange, buildCountsWorkbook } from '../services/countExport.js';

const router = Router();

router.post('/counts.xlsx', requireAuth, requireAdmin, async (req, res, next) => {
  try {
    const desde = String(req.body?.desde || '').trim();
    const hasta = String(req.body?.hasta || '').trim();
    const checked = assertExportRange({ desde, hasta });
    if (!checked.ok) return res.status(checked.status).json({ error: checked.error });

    const buffer = await buildCountsWorkbook({ desde, hasta });
    const stamp = `${desde}_${hasta}`;
    res.setHeader(
      'Content-Type',
      'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
    );
    res.setHeader('Content-Disposition', `attachment; filename="solana-conteos-${stamp}.xlsx"`);
    res.send(Buffer.from(buffer));
  } catch (e) {
    if (e.status) return res.status(e.status).json({ error: e.message });
    next(e);
  }
});

export default router;
