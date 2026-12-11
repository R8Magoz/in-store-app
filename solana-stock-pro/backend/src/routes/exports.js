import { Router } from 'express';
import { requireAuth } from '../middleware/auth.js';
import { requireAdmin } from '../middleware/roles.js';
import { actorUserId } from '../middleware/elevation.js';
import { assertExportRange } from '../services/countExport.js';
import { buildExportWorkbook, exportFileName, exportPreview, loadExportData } from '../services/excelExport.js';

const router = Router();

function range(source) {
  const desde = String(source?.desde || '').trim();
  const hasta = String(source?.hasta || '').trim();
  return { desde, hasta, checked: assertExportRange({ desde, hasta }) };
}

/** Admins only: the Excel file for a period (Ajustes, Exportar a Excel) or a single day (Historial). */
router.post('/counts.xlsx', requireAuth, requireAdmin, async (req, res, next) => {
  try {
    const { desde, hasta, checked } = range(req.body);
    if (!checked.ok) return res.status(checked.status).json({ error: checked.error });
    const data = await loadExportData({ desde, hasta, userId: actorUserId(req) });
    const buffer = await buildExportWorkbook(data).xlsx.writeBuffer();
    const name = exportFileName(desde, hasta);
    res.setHeader('Content-Type', 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet');
    res.setHeader(
      'Content-Disposition',
      `attachment; filename="${name.normalize('NFD').replace(/[^\x20-\x7e]/g, '')}"; filename*=UTF-8''${encodeURIComponent(name)}`,
    );
    res.send(Buffer.from(buffer));
  } catch (e) {
    if (e.status) return res.status(e.status).json({ error: e.message });
    next(e);
  }
});

/** Admins only: what the file will hold ("El archivo tendrá"). */
router.get('/preview', requireAuth, requireAdmin, async (req, res, next) => {
  try {
    const { desde, hasta, checked } = range(req.query);
    if (!checked.ok) return res.status(checked.status).json({ error: checked.error });
    res.json({ preview: exportPreview(await loadExportData({ desde, hasta, userId: actorUserId(req) })) });
  } catch (e) {
    next(e);
  }
});

export default router;
