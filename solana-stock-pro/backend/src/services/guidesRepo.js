import { pool } from '../db.js';

export function slugify(title) {
  const base = String(title || '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 80);
  return base || `guia-${Date.now()}`;
}

export async function ensureUniqueSlug(client, desired, excludeId = null) {
  let slug = desired;
  let n = 2;
  for (;;) {
    const { rows } = await client.query(
      `SELECT id FROM guides WHERE slug = $1 AND ($2::uuid IS NULL OR id <> $2) LIMIT 1`,
      [slug, excludeId],
    );
    if (rows.length === 0) return slug;
    slug = `${desired}-${n++}`;
  }
}

async function mapVideo(row) {
  if (!row) return null;
  return {
    id: row.id,
    title: row.title,
    provider: row.provider,
    externalId: row.external_id,
    startSeconds: row.start_seconds,
    description: row.description,
    isActive: row.is_active,
  };
}

export async function loadGuideDetail(client, idOrSlug, { includeDrafts }) {
  const { rows } = await client.query(
    `SELECT g.*,
            c.id AS category_id, c.name AS category_name,
            u.id AS yield_unit_id, u.name AS yield_unit_name, u.abrev AS yield_unit_abrev
     FROM guides g
     LEFT JOIN guide_categories c ON c.id = g.category_id
     LEFT JOIN units u ON u.id = g.yield_unit_id
     WHERE g.is_active = TRUE
       AND (g.id::text = $1 OR g.slug = $1)
       AND ($2::boolean OR g.is_published = TRUE)
     LIMIT 1`,
    [idOrSlug, includeDrafts],
  );
  const g = rows[0];
  if (!g) return null;

  const { rows: ingredients } = await client.query(
    `SELECT i.*, p.name AS product_name, un.name AS unit_name, un.abrev AS unit_abrev
     FROM guide_ingredients i
     LEFT JOIN products p ON p.id = i.product_id
     LEFT JOIN units un ON un.id = i.unit_id
     WHERE i.guide_id = $1
     ORDER BY i.sort_order ASC, i.created_at ASC`,
    [g.id],
  );

  const { rows: steps } = await client.query(
    `SELECT s.*,
            v.id AS v_id, v.title AS v_title, v.provider AS v_provider,
            v.external_id AS v_external_id, v.start_seconds AS v_start_seconds,
            v.description AS v_description, v.is_active AS v_is_active
     FROM guide_steps s
     LEFT JOIN videos v ON v.id = s.video_id
     WHERE s.guide_id = $1
     ORDER BY s.step_number ASC`,
    [g.id],
  );

  const { rows: guideVideos } = await client.query(
    `SELECT gv.sort_order, v.*
     FROM guide_videos gv
     JOIN videos v ON v.id = gv.video_id
     WHERE gv.guide_id = $1 AND v.is_active = TRUE
     ORDER BY gv.sort_order ASC`,
    [g.id],
  );

  return {
    id: g.id,
    type: g.type,
    title: g.title,
    slug: g.slug,
    summary: g.summary || '',
    coverImageUrl: g.cover_image_url || '',
    prepMinutes: g.prep_minutes,
    yieldQty: g.yield_qty !== null ? Number(g.yield_qty) : null,
    yieldUnitId: g.yield_unit_id,
    yieldUnit: g.yield_unit_id
      ? { id: g.yield_unit_id, name: g.yield_unit_name, abrev: g.yield_unit_abrev }
      : null,
    categoryId: g.category_id,
    category: g.category_id ? { id: g.category_id, name: g.category_name } : null,
    isPublished: g.is_published,
    version: g.version,
    createdAt: g.created_at,
    updatedAt: g.updated_at,
    ingredients: ingredients.map((i) => ({
      id: i.id,
      productId: i.product_id,
      productName: i.product_name || null,
      freeTextName: i.free_text_name,
      quantity: Number(i.quantity),
      unitId: i.unit_id,
      unit: i.unit_id ? { id: i.unit_id, name: i.unit_name, abrev: i.unit_abrev } : null,
      notes: i.notes || '',
      sortOrder: i.sort_order,
    })),
    steps: steps.map((s) => ({
      id: s.id,
      stepNumber: s.step_number,
      instruction: s.instruction,
      tip: s.tip || '',
      timerSeconds: s.timer_seconds,
      videoId: s.video_id,
      video: s.v_id
        ? {
            id: s.v_id,
            title: s.v_title,
            provider: s.v_provider,
            externalId: s.v_external_id,
            startSeconds: s.v_start_seconds,
            description: s.v_description,
            isActive: s.v_is_active,
          }
        : null,
    })),
    videos: await Promise.all(guideVideos.map((v) => mapVideo(v))),
  };
}

export async function listGuides(client, { includeDrafts, type, categoryId, q }) {
  const params = [includeDrafts];
  let where = `g.is_active = TRUE AND ($1::boolean OR g.is_published = TRUE)`;
  if (type) {
    params.push(type);
    where += ` AND g.type = $${params.length}`;
  }
  if (categoryId) {
    params.push(categoryId);
    where += ` AND g.category_id = $${params.length}`;
  }
  if (q) {
    params.push(`%${q}%`);
    where += ` AND (g.title ILIKE $${params.length} OR coalesce(g.summary,'') ILIKE $${params.length})`;
  }

  const { rows } = await client.query(
    `SELECT g.id, g.type, g.title, g.slug, g.summary, g.cover_image_url,
            g.prep_minutes, g.is_published, g.version, g.updated_at,
            c.id AS category_id, c.name AS category_name
     FROM guides g
     LEFT JOIN guide_categories c ON c.id = g.category_id
     WHERE ${where}
     ORDER BY coalesce(c.sort_order, 999), g.is_published ASC, g.title ASC`,
    params,
  );

  return rows.map((g) => ({
    id: g.id,
    type: g.type,
    title: g.title,
    slug: g.slug,
    summary: g.summary || '',
    coverImageUrl: g.cover_image_url || '',
    prepMinutes: g.prep_minutes,
    isPublished: g.is_published,
    version: g.version,
    updatedAt: g.updated_at,
    categoryId: g.category_id,
    category: g.category_id ? { id: g.category_id, name: g.category_name } : null,
  }));
}

export { pool };
