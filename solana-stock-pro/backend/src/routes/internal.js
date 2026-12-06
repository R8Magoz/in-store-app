import { Router } from 'express';
import { config } from '../config.js';
import { processDueCountEmails } from '../services/countEmails.js';
import { deliverPendingEmails } from '../services/notifications.js';

const router = Router();

function requireProxySecret(req, res, next) {
  const expected = process.env.PROXY_SHARED_SECRET || config.proxySharedSecret;
  if (!expected) {
    return res.status(503).json({ error: 'PROXY_SHARED_SECRET no configurado' });
  }
  const got = String(req.get('x-proxy-secret') || req.get('authorization')?.replace(/^Bearer\s+/i, '') || '');
  if (!got || got !== expected) {
    return res.status(401).json({ error: 'No autorizado' });
  }
  return next();
}

/**
 * Cron entry: process due count emails + legacy notification digests.
 * Worker should call every 5 minutes, only 07:00–23:00 Europe/Madrid.
 */
router.post('/process-emails', requireProxySecret, async (req, res, next) => {
  try {
    const nowIso = req.body?.now ? String(req.body.now) : null;
    const now = nowIso ? new Date(nowIso) : new Date();
    if (Number.isNaN(now.getTime())) {
      return res.status(400).json({ error: 'now inválido' });
    }
    const counts = await processDueCountEmails({ now });
    // Keep legacy low-stock / count_closed notification mail until fully retired.
    await deliverPendingEmails();
    res.json({ ok: true, at: now.toISOString(), counts });
  } catch (e) {
    next(e);
  }
});

export default router;
