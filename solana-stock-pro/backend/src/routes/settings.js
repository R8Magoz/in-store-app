import { Router } from 'express';
import { pool } from '../db.js';
import { requireAuth } from '../middleware/auth.js';
import { ROLES, effectiveRole, requireAdmin } from '../middleware/roles.js';
import { ACTIONS, writeAudit } from '../services/audit.js';
import { actorUserId } from '../middleware/elevation.js';
import {
  getEmailSnapshot,
  listRecentEmails,
  loadDailyEmailSettings,
  previewLatestCountEmails,
} from '../services/countEmails.js';
import { normaliseSlots } from '../services/dailyEmailSchedule.js';
import { loadConteosSettings, validateConteosSettings } from '../services/turnos.js';

export const MAX_RECIPIENTS = 10;
const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** Validate a recipients list. Returns { emails } or { error }. */
export function validateRecipients(raw) {
  if (!Array.isArray(raw)) return { error: 'Los destinatarios deben ser una lista' };
  const emails = [];
  for (const item of raw) {
    const email = String(item ?? '').trim().toLowerCase();
    if (!email) continue;
    if (!EMAIL_RE.test(email) || email.length > 254) {
      return { error: `El email “${email}” no es válido` };
    }
    if (emails.includes(email)) return { error: `El email “${email}” ya está en la lista` };
    emails.push(email);
  }
  if (emails.length > MAX_RECIPIENTS) {
    return { error: `Como máximo ${MAX_RECIPIENTS} destinatarios` };
  }
  return { emails };
}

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
      const checked = validateRecipients(req.body.notifyEmails);
      if (checked.error) return res.status(400).json({ error: checked.error });
      notifyEmails = checked.emails;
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

/** Admin-only: daily email settings (switch, recipients, send time per weekday). */
router.get('/daily-email', requireAuth, requireAdmin, async (req, res, next) => {
  try {
    res.json({ dailyEmail: await loadDailyEmailSettings() });
  } catch (e) {
    next(e);
  }
});

router.put('/daily-email', requireAuth, requireAdmin, async (req, res, next) => {
  try {
    const body = req.body || {};
    if (typeof body.enabled !== 'boolean') {
      return res.status(400).json({ error: 'Falta indicar si se envía el email diario' });
    }
    const checked = validateRecipients(body.recipients);
    if (checked.error) return res.status(400).json({ error: checked.error });
    const slots = normaliseSlots(body.slots);
    if (!slots) {
      return res.status(400).json({ error: 'Las horas de envío no son válidas' });
    }
    await pool.query(
      `UPDATE app_settings
       SET daily_email_enabled = $1, notify_emails = $2, daily_email_slots = $3::jsonb,
           updated_at = now(), updated_by = $4
       WHERE id = 1`,
      [body.enabled, checked.emails, JSON.stringify(slots), actorUserId(req)],
    );
    await writeAudit({
      actorUserId: actorUserId(req),
      action: ACTIONS.SETTINGS_UPDATED,
      entityType: 'app_settings',
      entityId: null,
      metadata: { dailyEmail: { enabled: body.enabled, recipients: checked.emails.length, slots } },
      req,
    });
    res.json({ dailyEmail: await loadDailyEmailSettings() });
  } catch (e) {
    next(e);
  }
});

/** Admin-only: Conteos (two counts a day: switch, times, days, compulsory at midday). */
router.get('/conteos', requireAuth, requireAdmin, async (_req, res, next) => {
  try {
    res.json({ conteos: await loadConteosSettings() });
  } catch (e) {
    next(e);
  }
});

router.put('/conteos', requireAuth, requireAdmin, async (req, res, next) => {
  try {
    const checked = validateConteosSettings(req.body);
    if (checked.error) return res.status(400).json({ error: checked.error });
    const c = checked.settings;
    await pool.query(
      `UPDATE app_settings
       SET dos_conteos_enabled = $1, conteo_mediodia_desde = $2, conteo_noche_desde = $3,
           dos_conteos_dias = $4::smallint[], obligatorios_mediodia = $5,
           updated_at = now(), updated_by = $6
       WHERE id = 1`,
      [c.enabled, c.mediodiaDesde, c.nocheDesde, c.dias, c.obligatoriosMediodia, actorUserId(req)],
    );
    await writeAudit({
      actorUserId: actorUserId(req),
      action: ACTIONS.SETTINGS_UPDATED,
      entityType: 'app_settings',
      entityId: null,
      metadata: { conteos: c },
      req,
    });
    res.json({ conteos: await loadConteosSettings() });
  } catch (e) {
    next(e);
  }
});

/** Admin-only: the latest built daily emails (Últimos envíos). */
router.get('/daily-email/envios', requireAuth, requireAdmin, async (req, res, next) => {
  try {
    res.json({ envios: await listRecentEmails(10) });
  } catch (e) {
    next(e);
  }
});

/** Admin-only: one stored email, exactly as it was built. */
router.get('/daily-email/envios/:id', requireAuth, requireAdmin, async (req, res, next) => {
  try {
    if (!UUID_RE.test(req.params.id)) return res.status(404).json({ error: 'Envío no encontrado' });
    const envio = await getEmailSnapshot(req.params.id);
    if (!envio) return res.status(404).json({ error: 'Envío no encontrado' });
    res.json({ envio });
  } catch (e) {
    next(e);
  }
});

export default router;
