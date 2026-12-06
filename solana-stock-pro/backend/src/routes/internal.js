import { Router } from 'express';
import { config } from '../config.js';
import { processDueCountEmails } from '../services/countEmails.js';
import { deliverPendingEmails } from '../services/notifications.js';

const router = Router();

/**
 * Worker-only credential. Must NOT be PROXY_SHARED_SECRET — Pages injects that
 * on every /api proxy hop, so browser traffic would otherwise pass this guard.
 */
function requireCronSecret(req, res, next) {
  const expected = process.env.CRON_SHARED_SECRET || config.cronSharedSecret;
  if (!expected) {
    return res.status(503).json({ error: 'CRON_SHARED_SECRET no configurado' });
  }
  const got = String(
    req.get('x-cron-secret') || req.get('authorization')?.replace(/^Bearer\s+/i, '') || '',
  );
  if (!got || got !== expected) {
    return res.status(401).json({ error: 'No autorizado' });
  }
  return next();
}

/**
 * Cron entry: process due count emails + legacy notification digests.
 * Worker should call every 5 minutes, only 07:00–23:00 Europe/Madrid.
 * Processing time is always server now (body.now only in AUTH_TEST_MODE).
 */
router.post('/process-emails', requireCronSecret, async (req, res, next) => {
  try {
    let now = new Date();
    if (config.authTestMode && req.body?.now) {
      const parsed = new Date(String(req.body.now));
      if (Number.isNaN(parsed.getTime())) {
        return res.status(400).json({ error: 'now inválido' });
      }
      now = parsed;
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
