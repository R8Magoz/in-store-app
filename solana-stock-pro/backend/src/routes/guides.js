import { Router } from 'express';
import { pool } from '../db.js';
import { requireAuth } from '../middleware/auth.js';
import { ROLES, requireAdmin } from '../middleware/roles.js';
import { actorUserId } from '../middleware/elevation.js';
import { ACTIONS, writeAudit } from '../services/audit.js';
import {
  ensureUniqueSlug,
  listGuides,
  loadGuideDetail,
  slugify,
} from '../services/guidesRepo.js';

const router = Router();

function isAdmin(req) {
  return req.user?.role === ROLES.ADMIN;
}

function validateIngredients(type, ingredients) {
  if (!Array.isArray(ingredients)) {
    return 'Los ingredientes deben ser una lista';
  }
  if (type === 'procedimiento' && ingredients.length > 0) {
    return 'Los procedimientos no pueden tener ingredientes';
  }
  for (const ing of ingredients) {
    const hasProduct = ing?.productId != null && String(ing.productId).trim() !== '';
    const free = ing?.freeTextName != null ? String(ing.freeTextName).trim() : '';
    const hasFree = free.length > 0;
    if (hasProduct && hasFree) {
      return 'Cada ingrediente debe tener producto o texto libre, no ambos';
    }
    if (!hasProduct && !hasFree) {
      return 'Cada ingrediente necesita un producto o un nombre libre';
    }
  }
  return null;
}

router.get('/categories', requireAuth, async (req, res, next) => {
  try {
    const { rows } = await pool.query(
      `SELECT id, name, sort_order AS "sortOrder", is_active AS "isActive"
       FROM guide_categories
       WHERE is_active = TRUE
       ORDER BY sort_order ASC, name ASC`,
    );
    res.json({ categories: rows });
  } catch (e) {
    next(e);
  }
});

router.post('/categories', requireAuth, requireAdmin, async (req, res, next) => {
  try {
    const name = String(req.body?.name || '').trim();
    const sortOrder = Number.isFinite(Number(req.body?.sortOrder)) ? Number(req.body.sortOrder) : 0;
    if (!name) return res.status(400).json({ error: 'El nombre de la categoría es obligatorio' });
    const { rows } = await pool.query(
      `INSERT INTO guide_categories (name, sort_order, created_by, updated_by)
       VALUES ($1, $2, $3, $3)
       RETURNING id, name, sort_order AS "sortOrder", is_active AS "isActive"`,
      [name, sortOrder, actorUserId(req)],
    );
    await writeAudit({
      actorUserId: actorUserId(req),
      action: ACTIONS.GUIDE_CATEGORY_CREATED,
      entityType: 'guide_category',
      entityId: rows[0].id,
      metadata: { name },
      req,
    });
    res.status(201).json({ category: rows[0] });
  } catch (e) {
    if (e.code === '23505') return res.status(409).json({ error: 'Ya existe una categoría con ese nombre' });
    next(e);
  }
});

router.get('/', requireAuth, async (req, res, next) => {
  try {
    const includeDrafts = isAdmin(req);
    const type = req.query.type ? String(req.query.type) : null;
    if (type && type !== 'receta' && type !== 'procedimiento') {
      return res.status(400).json({ error: 'Tipo de guía no válido' });
    }
    const categoryId = req.query.categoryId ? String(req.query.categoryId) : null;
    const q = req.query.q ? String(req.query.q).trim() : '';
    const guides = await listGuides(pool, { includeDrafts, type, categoryId, q });
    res.json({ guides });
  } catch (e) {
    next(e);
  }
});

router.get('/:idOrSlug', requireAuth, async (req, res, next) => {
  try {
    const guide = await loadGuideDetail(pool, req.params.idOrSlug, { includeDrafts: isAdmin(req) });
    if (!guide) return res.status(404).json({ error: 'Guía no encontrada' });
    res.json({ guide });
  } catch (e) {
    next(e);
  }
});

router.post('/', requireAuth, requireAdmin, async (req, res, next) => {
  const client = await pool.connect();
  try {
    const type = req.body?.type === 'procedimiento' ? 'procedimiento' : 'receta';
    const title = String(req.body?.title || '').trim();
    if (!title) return res.status(400).json({ error: 'El título es obligatorio' });

    await client.query('BEGIN');
    const slug = await ensureUniqueSlug(client, slugify(title));
    const categoryId = req.body?.categoryId || null;
    const { rows } = await client.query(
      `INSERT INTO guides (
         type, title, slug, category_id, summary, cover_image_url,
         prep_minutes, yield_qty, yield_unit_id, is_published, version, edited_at, created_by, updated_by
       ) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9, FALSE, 1, now(), $10, $10)
       RETURNING id`,
      [
        type,
        title,
        slug,
        categoryId,
        String(req.body?.summary || ''),
        req.body?.coverImageUrl || null,
        req.body?.prepMinutes ?? null,
        req.body?.yieldQty ?? null,
        req.body?.yieldUnitId || null,
        actorUserId(req),
      ],
    );
    const id = rows[0].id;

    // optional starter step so detail is usable
    await client.query(
      `INSERT INTO guide_steps (guide_id, step_number, instruction, created_by, updated_by)
       VALUES ($1, 1, $2, $3, $3)`,
      [id, 'Describe el primer paso…', actorUserId(req)],
    );

    await writeAudit({
      actorUserId: actorUserId(req),
      action: ACTIONS.GUIDE_CREATED,
      entityType: 'guide',
      entityId: id,
      metadata: { title, type, slug },
      req,
    });
    await client.query('COMMIT');

    const guide = await loadGuideDetail(pool, id, { includeDrafts: true });
    res.status(201).json({ guide });
  } catch (e) {
    await client.query('ROLLBACK');
    next(e);
  } finally {
    client.release();
  }
});

router.put('/:id', requireAuth, requireAdmin, async (req, res, next) => {
  const client = await pool.connect();
  try {
    const id = req.params.id;
    const body = req.body || {};
    const clientVersion = body.version;

    if (clientVersion === undefined || clientVersion === null) {
      return res.status(400).json({ error: 'Debes enviar la versión actual de la guía' });
    }

    const type = body.type;
    if (type !== 'receta' && type !== 'procedimiento') {
      return res.status(400).json({ error: 'Tipo de guía no válido' });
    }
    const title = String(body.title || '').trim();
    if (!title) return res.status(400).json({ error: 'El título es obligatorio' });

    const ingredients = Array.isArray(body.ingredients) ? body.ingredients : [];
    const steps = (Array.isArray(body.steps) ? body.steps : [])
      .map((st) => ({ ...st, instruction: String(st?.instruction || '').trim() }))
      .filter((st) => st.instruction);
    const videoIds = Array.isArray(body.videoIds) ? body.videoIds : [];

    const ingErr = validateIngredients(type, ingredients);
    if (ingErr) return res.status(400).json({ error: ingErr });
    if (type === 'procedimiento' && steps.length === 0) {
      return res.status(400).json({ error: 'El procedimiento necesita al menos un paso' });
    }

    await client.query('BEGIN');

    const { rows: currentRows } = await client.query(
      `SELECT id, version, is_published, is_active, slug FROM guides WHERE id = $1 FOR UPDATE`,
      [id],
    );
    const current = currentRows[0];
    if (!current || !current.is_active) {
      await client.query('ROLLBACK');
      return res.status(404).json({ error: 'Guía no encontrada' });
    }
    if (Number(current.version) !== Number(clientVersion)) {
      await client.query('ROLLBACK');
      return res.status(409).json({
        error: 'Otra persona ha modificado esta guía. Recarga para ver los cambios.',
      });
    }

    const desiredSlug = body.slug ? slugify(body.slug) : slugify(title);
    const slug = await ensureUniqueSlug(client, desiredSlug, id);
    const isPublished = current.is_published;
    const nextVersion = isPublished ? Number(current.version) + 1 : Number(current.version);

    await client.query(
      `UPDATE guides SET
         type = $1, title = $2, slug = $3, category_id = $4, summary = $5,
         cover_image_url = $6, prep_minutes = $7, yield_qty = $8, yield_unit_id = $9,
         is_published = $10, version = $11, edited_at = now(), updated_at = now(), updated_by = $12
       WHERE id = $13`,
      [
        type,
        title,
        slug,
        body.categoryId || null,
        String(body.summary || ''),
        body.coverImageUrl || null,
        body.prepMinutes ?? null,
        body.yieldQty ?? null,
        body.yieldUnitId || null,
        isPublished,
        nextVersion,
        actorUserId(req),
        id,
      ],
    );

    await client.query('DELETE FROM guide_ingredients WHERE guide_id = $1', [id]);
    await client.query('DELETE FROM guide_steps WHERE guide_id = $1', [id]);
    await client.query('DELETE FROM guide_videos WHERE guide_id = $1', [id]);

    for (let i = 0; i < ingredients.length; i++) {
      const ing = ingredients[i];
      const hasProduct = ing?.productId != null && String(ing.productId).trim() !== '';
      await client.query(
        `INSERT INTO guide_ingredients (
           guide_id, product_id, free_text_name, quantity, unit_id, notes, sort_order, created_by, updated_by
         ) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$8)`,
        [
          id,
          hasProduct ? ing.productId : null,
          hasProduct ? null : String(ing.freeTextName).trim(),
          Number(ing.quantity) || 0,
          ing.unitId || null,
          ing.notes ? String(ing.notes) : null,
          Number.isFinite(Number(ing.sortOrder)) ? Number(ing.sortOrder) : i,
          actorUserId(req),
        ],
      );
    }

    for (let i = 0; i < steps.length; i++) {
      const st = steps[i];
      const instruction = String(st?.instruction || '').trim();
      if (!instruction) {
        await client.query('ROLLBACK');
        return res.status(400).json({ error: 'Cada paso necesita una instrucción' });
      }
      await client.query(
        `INSERT INTO guide_steps (
           guide_id, step_number, instruction, tip, video_id, timer_seconds, created_by, updated_by
         ) VALUES ($1,$2,$3,$4,$5,$6,$7,$7)`,
        [
          id,
          i + 1,
          instruction,
          st.tip ? String(st.tip) : null,
          st.videoId || null,
          st.timerSeconds ?? null,
          actorUserId(req),
        ],
      );
    }

    for (let i = 0; i < videoIds.length; i++) {
      const videoId = videoIds[i];
      if (!videoId) continue;
      await client.query(
        `INSERT INTO guide_videos (guide_id, video_id, sort_order, created_by, updated_by)
         VALUES ($1,$2,$3,$4,$4)
         ON CONFLICT (guide_id, video_id) DO UPDATE SET sort_order = EXCLUDED.sort_order`,
        [id, videoId, i, actorUserId(req)],
      );
    }

    await writeAudit({
      actorUserId: actorUserId(req),
      action: ACTIONS.GUIDE_UPDATED,
      entityType: 'guide',
      entityId: id,
      metadata: {
        versionFrom: current.version,
        versionTo: nextVersion,
        fields: ['title', 'type', 'summary', 'ingredients', 'steps', 'videos', 'isPublished'],
        isPublished,
      },
      req,
    });

    await client.query('COMMIT');
    const guide = await loadGuideDetail(pool, id, { includeDrafts: true });
    res.json({ guide });
  } catch (e) {
    try { await client.query('ROLLBACK'); } catch (_) { /* ignore */ }
    if (e.code === '23514') {
      return res.status(400).json({ error: 'Datos de ingredientes o pasos no válidos' });
    }
    next(e);
  } finally {
    client.release();
  }
});

router.post('/:id/publish', requireAuth, requireAdmin, async (req, res, next) => {
  try {
    const publish = req.body?.publish !== false;
    const { rows } = await pool.query(
      `UPDATE guides SET is_published = $1, edited_at = now(), updated_at = now(), updated_by = $2
       WHERE id = $3 AND is_active = TRUE
       RETURNING id, is_published AS "isPublished", version`,
      [publish, actorUserId(req), req.params.id],
    );
    if (!rows[0]) return res.status(404).json({ error: 'Guía no encontrada' });
    await writeAudit({
      actorUserId: actorUserId(req),
      action: publish ? ACTIONS.GUIDE_PUBLISHED : ACTIONS.GUIDE_UNPUBLISHED,
      entityType: 'guide',
      entityId: rows[0].id,
      metadata: { isPublished: publish },
      req,
    });
    const guide = await loadGuideDetail(pool, rows[0].id, { includeDrafts: true });
    res.json({ guide });
  } catch (e) {
    next(e);
  }
});

router.delete('/:id', requireAuth, requireAdmin, async (req, res, next) => {
  try {
    const { rows } = await pool.query(
      `UPDATE guides SET is_active = FALSE, is_published = FALSE, updated_at = now(), updated_by = $1
       WHERE id = $2 AND is_active = TRUE
       RETURNING id`,
      [actorUserId(req), req.params.id],
    );
    if (!rows[0]) return res.status(404).json({ error: 'Guía no encontrada' });
    await writeAudit({
      actorUserId: actorUserId(req),
      action: ACTIONS.GUIDE_SOFT_DELETED,
      entityType: 'guide',
      entityId: rows[0].id,
      metadata: {},
      req,
    });
    res.json({ ok: true });
  } catch (e) {
    next(e);
  }
});

export default router;
