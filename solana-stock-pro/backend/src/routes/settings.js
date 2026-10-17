import { Router } from 'express';
import { pool } from '../db.js';
import { requireAuth } from '../middleware/auth.js';
import { requireAdmin } from '../middleware/roles.js';
import { ACTIONS, writeAudit } from '../services/audit.js';

const router = Router();

function mapSettings(row) {
  return {
    storeName: row.store_name,
    currency: row.currency,
    defaultMinStock: row.default_min_stock != null ? Number(row.default_min_stock) : 0,
    allowedVideoHosts: row.allowed_video_hosts || [],
  };
}

router.get('/', requireAuth, async (_req, res, next) => {
  try {
    const { rows } = await pool.query(
      `SELECT store_name, currency, default_min_stock, allowed_video_hosts
       FROM app_settings WHERE id = 1`,
    );
    if (!rows[0]) return res.status(404).json({ error: 'Ajustes no encontrados' });
    res.json({ settings: mapSettings(rows[0]) });
  } catch (e) {
    next(e);
  }
});

router.patch('/', requireAuth, requireAdmin, async (req, res, next) => {
  try {
    const { rows: existingRows } = await pool.query(
      `SELECT store_name, currency, default_min_stock, allowed_video_hosts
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
           updated_at = now(),
           updated_by = $5
       WHERE id = 1
       RETURNING store_name, currency, default_min_stock, allowed_video_hosts`,
      [storeName, currency, defaultMinStock, allowedVideoHosts, req.user.id],
    );

    await writeAudit({
      actorUserId: req.user.id,
      action: ACTIONS.SETTINGS_UPDATED,
      entityType: 'app_settings',
      entityId: null,
      metadata: { storeName, currency, defaultMinStock },
      req,
    });

    res.json({ settings: mapSettings(rows[0]) });
  } catch (e) {
    next(e);
  }
});

export default router;
