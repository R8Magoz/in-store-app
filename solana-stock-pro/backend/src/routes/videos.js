import { Router } from 'express';
import { pool } from '../db.js';
import { requireAuth } from '../middleware/auth.js';
import { requireAdmin } from '../middleware/roles.js';
import { ACTIONS, writeAudit } from '../services/audit.js';
import { hostAllowed, parseVideoUrl } from '../services/videoUrl.js';
import { actorUserId } from '../middleware/elevation.js';

const router = Router();

async function getAllowedHosts(client) {
  const { rows } = await client.query('SELECT allowed_video_hosts FROM app_settings WHERE id = 1');
  return rows[0]?.allowed_video_hosts || [];
}

router.post('/', requireAuth, requireAdmin, async (req, res, next) => {
  const client = await pool.connect();
  try {
    const url = req.body?.url;
    const title = String(req.body?.title || '').trim();
    const description = req.body?.description != null ? String(req.body.description) : null;

    if (!url) {
      return res.status(400).json({ error: 'La URL del vídeo es obligatoria' });
    }

    const parsed = parseVideoUrl(url);
    if (parsed.error) {
      return res.status(400).json({ error: parsed.error });
    }

    const allowed = await getAllowedHosts(client);
    if (!hostAllowed(parsed.host, allowed)) {
      return res.status(400).json({ error: 'El dominio del vídeo no está permitido' });
    }

    const displayTitle = title || `${parsed.provider} ${parsed.externalId}`;

    const existing = await client.query(
      `SELECT id, title, provider, external_id, start_seconds, description, is_active
       FROM videos WHERE provider = $1 AND external_id = $2 LIMIT 1`,
      [parsed.provider, parsed.externalId],
    );

    let video;
    if (existing.rows[0]) {
      const { rows } = await client.query(
        `UPDATE videos SET title = COALESCE(NULLIF($1, ''), title),
           start_seconds = $2,
           description = COALESCE($3, description),
           is_active = TRUE,
           updated_at = now(), updated_by = $4
         WHERE id = $5
         RETURNING id, title, provider, external_id AS "externalId", start_seconds AS "startSeconds",
                   description, is_active AS "isActive"`,
        [displayTitle, parsed.startSeconds || 0, description, actorUserId(req), existing.rows[0].id],
      );
      video = rows[0];
    } else {
      const { rows } = await client.query(
        `INSERT INTO videos (title, provider, external_id, start_seconds, description, is_active, created_by, updated_by)
         VALUES ($1, $2, $3, $4, $5, TRUE, $6, $6)
         RETURNING id, title, provider, external_id AS "externalId", start_seconds AS "startSeconds",
                   description, is_active AS "isActive"`,
        [displayTitle, parsed.provider, parsed.externalId, parsed.startSeconds || 0, description, actorUserId(req)],
      );
      video = rows[0];
    }

    await writeAudit({
      actorUserId: actorUserId(req),
      action: ACTIONS.VIDEO_UPSERT,
      entityType: 'video',
      entityId: video.id,
      metadata: { provider: video.provider, externalId: video.externalId },
      req,
    });

    res.status(201).json({ video });
  } catch (e) {
    next(e);
  } finally {
    client.release();
  }
});

router.get('/', requireAuth, requireAdmin, async (req, res, next) => {
  try {
    const { rows } = await pool.query(
      `SELECT id, title, provider, external_id AS "externalId", start_seconds AS "startSeconds",
              description, is_active AS "isActive"
       FROM videos
       WHERE is_active = TRUE
       ORDER BY created_at DESC
       LIMIT 200`,
    );
    res.json({ videos: rows });
  } catch (e) {
    next(e);
  }
});

export default router;
