import { Router } from 'express';
import { pool } from '../db.js';
import { requireAuth } from '../middleware/auth.js';
import { ROLES, effectiveRole, requireAdmin } from '../middleware/roles.js';
import { ACTIONS, writeAudit } from '../services/audit.js';
import { actorUserId } from '../middleware/elevation.js';
import { previewLatestCountEmails } from '../services/countEmails.js';

const router = Router();

function mapSettings(row, { includeNotifyEmails = false } = {}) {
  const settings = {
    storeName: row.store_name,
    currency: row.currency,
    defaultMinStock: row.default_min_stock != null ? Number(row.default_min_stock) : 0,
    allowedVideoHosts: row.allowed_video_hosts || [],
  };
  if (includeNotifyEmails) {
    settings.notifyEmails = row.notify_emails || [];
  }
  return settings;
}

router.get('/', requireAuth, async (req, res, next) => {
  try {
    const { rows } = await pool.query(
      `SELECT store_name, currency, default_min_stock, allowed_video_hosts, notify_emails
       FROM app_settings WHERE id = 1`,
    );
    if (!rows[0]) return res.status(404).json({ error: 'Ajustes no encontrados' });
    res.json({
      settings: mapSettings(rows[0], { includeNotifyEmails: effectiveRole(req) === ROLES.ADMIN }),
    });
  } catch (e) {
    next(e);
  }
});

router.patch('/', requireAuth, requireAdmin, async (req, res, next) => {
  try {
    const { rows: existingRows } = await pool.query(
      `SELECT store_name, currency, default_min_stock, allowed_video_hosts, notify_emails
       FROM app_settings WHERE id = 1`,
    );
    if (!existingRows[0]) return res.status(404).json({ error: 'Ajustes no encontrados' });
    const existing = existingRows[0];

    const storeName =
      req.body?.storeName !== undefined
        ? String(req.body.storeName).trim()
        : existing.store_name;
    if (!storeName) {
      return res.status(400).json({ error: 'El nombre de la tienda es obligatorio' });
    }

    const currency =
      req.body?.currency !== undefined
        ? String(req.body.currency).trim().toUpperCase()
        : existing.currency;
    if (!currency || currency.length < 3 || currency.length > 8) {
      return res.status(400).json({ error: 'La moneda no es válida' });
    }

    let defaultMinStock = Number(existing.default_min_stock);
    if (req.body?.defaultMinStock !== undefined) {
      defaultMinStock = Number(req.body.defaultMinStock);
      if (!Number.isFinite(defaultMinStock) || defaultMinStock < 0) {
        return res.status(400).json({ error: 'El stock mínimo por defecto no puede ser negativo' });
      }
    }

    let notifyEmails = existing.notify_emails || [];
    if (req.body?.notifyEmails !== undefined) {
      if (!Array.isArray(req.body.notifyEmails)) {
        return res.status(400).json({ error: 'Los correos de aviso deben ser una lista' });
      }
      notifyEmails = req.body.notifyEmails.map((email) => String(email || '').trim().toLowerCase()).filter(Boolean);
      if (notifyEmails.some((email) => !email.includes('@'))) {
        return res.status(400).json({ error: 'Hay un correo de aviso que no es válido' });
      }
    }

    let allowedVideoHosts = existing.allowed_video_hosts || [];
    if (req.body?.allowedVideoHosts !== undefined) {
      if (!Array.isArray(req.body.allowedVideoHosts)) {
        return res.status(400).json({ error: 'Los dominios de vídeo deben ser una lista' });
      }
      allowedVideoHosts = req.body.allowedVideoHosts
        .map((h) => String(h || '').trim().toLowerCase())
        .filter(Boolean);
      if (allowedVideoHosts.length === 0) {
        return res.status(400).json({ error: 'Debe haber al menos un dominio de vídeo permitido' });
      }
    }

    const { rows } = await pool.query(
      `UPDATE app_settings
       SET store_name = $1,
           currency = $2,
           default_min_stock = $3,
           allowed_video_hosts = $4,
           notify_emails = $5,
           updated_at = now(),
           updated_by = $6
       WHERE id = 1
       RETURNING store_name, currency, default_min_stock, allowed_video_hosts, notify_emails`,
      [storeName, currency, defaultMinStock, allowedVideoHosts, notifyEmails, actorUserId(req)],
    );

    await writeAudit({
      actorUserId: actorUserId(req),
      action: ACTIONS.SETTINGS_UPDATED,
      entityType: 'app_settings',
      entityId: null,
      metadata: { storeName, currency, defaultMinStock },
      req,
    });

    res.json({ settings: mapSettings(rows[0], { includeNotifyEmails: true }) });
  } catch (e) {
    next(e);
  }
});

/** Admin-only: rendered count emails for the latest closed session (no send). */
router.get('/email-preview', requireAuth, requireAdmin, async (req, res, next) => {
  try {
    const preview = await previewLatestCountEmails();
    res.json(preview);
  } catch (e) {
    next(e);
  }
});

export default router;
