import { Router } from 'express';
import { parseEuros } from '../services/euros.js';
import multer from 'multer';
import { pool } from '../db.js';
import { requireAuth } from '../middleware/auth.js';
import { actorUserId } from '../middleware/elevation.js';
import { ROLES, effectiveRole, requireAdmin } from '../middleware/roles.js';
import { ACTIONS, writeAudit } from '../services/audit.js';
import { uploadProductPhoto } from '../services/cloudinaryUpload.js';
import { checkUnitChange, parseCountOrder } from '../services/productFields.js';
import { assertAllowedEntityName } from '../services/reservedTestNames.js';

const router = Router();
const PHOTO_MIME = new Set(['image/jpeg', 'image/png', 'image/webp', 'image/heic', 'image/heif']);
const photoUpload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: 5 * 1024 * 1024 },
  fileFilter(_req, file, cb) {
    if (PHOTO_MIME.has(String(file.mimetype || '').toLowerCase())) {
      cb(null, true);
      return;
    }
    const err = new Error('Solo se aceptan fotos (JPG, PNG, WebP o HEIC).');
    err.status = 400;
    cb(err);
  },
});

const COLOR_TOKENS = new Set(['oliva', 'azulejo', 'teja', 'sol', 'harina']);

function isAdmin(req) {
  return effectiveRole(req) === ROLES.ADMIN;
}

function truthyQuery(v) {
  return v === '1' || v === 'true' || v === 'yes';
}

/**
 * Compulsory ISO weekdays (1 = lunes ... 7 = domingo). undefined = not sent;
 * null = invalid; otherwise a sorted, de-duplicated array (empty = always optional).
 */
function parseCompulsoryDays(value) {
  if (value === undefined) return undefined;
  if (!Array.isArray(value)) return null;
  const days = new Set();
  for (const v of value) {
    const n = Number(v);
    if (!Number.isInteger(n) || n < 1 || n > 7) return null;
    days.add(n);
  }
  return [...days].sort((a, b) => a - b);
}

const ALL_DAYS = [1, 2, 3, 4, 5, 6, 7];
const COMPULSORY_DAYS_ERROR = 'Los días obligatorios no son válidos';

function parseNum(v, { allowNull = false } = {}) {
  if (v === undefined || v === null || v === '') return allowNull ? null : NaN;
  const n = Number(v);
  return Number.isFinite(n) ? n : NaN;
}

function mapUnit(row) {
  return {
    id: row.id,
    name: row.name,
    abrev: row.abrev,
    sortOrder: row.sort_order,
    isActive: row.is_active,
    countStep: row.count_step != null ? Number(row.count_step) : 1,
  };
}

const INVALID = Symbol('invalid');
const MAX_STOCK_ERROR = 'El máximo tiene que ser un número';
const MAX_ABOVE_MIN_ERROR = 'El máximo tiene que ser mayor que el mínimo';

/** undefined = not sent; null = empty (no maximum); INVALID; otherwise a number. */
function parseMaxStock(raw) {
  if (raw === undefined) return undefined;
  if (raw === null || String(raw).trim() === '') return null;
  const n = Number(String(raw).replace(',', '.'));
  return Number.isFinite(n) && n >= 0 ? n : INVALID;
}

const COUNT_STEPS = new Set([0.5, 1]);
const COUNT_STEP_ERROR = 'El paso de + y − debe ser 1 o 0,5';

/** undefined = not sent; null = invalid; otherwise 0.5 or 1. */
function parseCountStep(raw) {
  if (raw === undefined) return undefined;
  const n = Number(String(raw).replace(',', '.'));
  return COUNT_STEPS.has(n) ? n : null;
}

function inUseByProductsError(count) {
  const n = Number(count) || 0;
  return n === 1 ? 'En uso por 1 producto' : `En uso por ${n} productos`;
}

async function countActiveProductsUsingUnit(clientOrPool, unitId) {
  const { rows } = await clientOrPool.query(
    `SELECT COUNT(*)::int AS n FROM products WHERE unit_base_id = $1 AND is_active = TRUE`,
    [unitId],
  );
  return rows[0]?.n || 0;
}

async function countActiveProductsUsingFamily(clientOrPool, familyId) {
  const { rows } = await clientOrPool.query(
    `SELECT COUNT(*)::int AS n FROM products WHERE family_id = $1 AND is_active = TRUE`,
    [familyId],
  );
  return rows[0]?.n || 0;
}

function mapFamily(row) {
  return {
    id: row.id,
    name: row.name,
    colorToken: row.color_token,
    sortOrder: row.sort_order,
    isActive: row.is_active,
  };
}

const ORDER_METHODS = ['portal', 'email', 'telefono', 'whatsapp'];

/**
 * Per-supplier ordering settings (all optional). `existing` gives the current values for PATCH.
 * Returns { values } or { error }.
 */
function parseOrderSettings(body = {}, existing = null) {
  const cur = existing
    ? {
        deliveryDays: (existing.delivery_days || []).map(Number),
        leadDays: Number(existing.lead_days ?? 1),
        cutoffTime: String(existing.cutoff_time || '12:00').slice(0, 5),
        orderMethod: existing.order_method ?? null,
        orderContact: existing.order_contact ?? null,
        minOrder: existing.min_order ?? null,
        minOrderEur: existing.min_order_eur == null ? null : Number(existing.min_order_eur),
      }
    : {
        deliveryDays: [],
        leadDays: 1,
        cutoffTime: '12:00',
        orderMethod: null,
        orderContact: null,
        minOrder: null,
        minOrderEur: null,
      };
  const v = { ...cur };
  if (body.deliveryDays !== undefined) {
    if (!Array.isArray(body.deliveryDays)) return { error: 'Los días de reparto no son válidos' };
    const days = [...new Set(body.deliveryDays.map(Number))].sort((a, b) => a - b);
    if (days.some((d) => !Number.isInteger(d) || d < 1 || d > 7)) {
      return { error: 'Los días de reparto no son válidos' };
    }
    v.deliveryDays = days;
  }
  if (body.leadDays !== undefined) {
    const n = body.leadDays === null || body.leadDays === '' ? 1 : Number(body.leadDays);
    if (!Number.isInteger(n) || n < 0 || n > 7) return { error: 'La antelación tiene que ser de 0 a 7 días' };
    v.leadDays = n;
  }
  if (body.cutoffTime !== undefined) {
    const t = body.cutoffTime === null || body.cutoffTime === '' ? '12:00' : String(body.cutoffTime).trim();
    if (!/^([01]\d|2[0-3]):[0-5]\d$/.test(t)) return { error: 'La hora límite no es válida' };
    v.cutoffTime = t;
  }
  if (body.orderMethod !== undefined) {
    const m = body.orderMethod === null || body.orderMethod === '' ? null : String(body.orderMethod);
    if (m !== null && !ORDER_METHODS.includes(m)) return { error: 'La forma de pedir no es válida' };
    v.orderMethod = m;
  }
  if (body.orderContact !== undefined) v.orderContact = String(body.orderContact ?? '').trim() || null;
  if (body.minOrder !== undefined) v.minOrder = String(body.minOrder ?? '').trim() || null;
  if (body.minOrderEur !== undefined) {
    const eur = parseEuros(body.minOrderEur);
    if (eur === undefined) return { error: 'El pedido mínimo tiene que ser un importe en euros, como 150 o 62,50' };
    v.minOrderEur = eur;
  }
  return { values: v };
}

function mapSupplier(row) {
  const supplier = {
    id: row.id,
    name: row.name,
    contactName: row.contact_name,
    phone: row.phone,
    whatsapp: row.whatsapp ?? null,
    email: row.email,
    website: row.website ?? null,
    orderNotes: row.order_notes,
    isActive: row.is_active,
    deliveryDays: (row.delivery_days || []).map(Number),
    leadDays: row.lead_days == null ? 1 : Number(row.lead_days),
    cutoffTime: String(row.cutoff_time || '12:00').slice(0, 5),
    orderMethod: row.order_method ?? null,
    orderContact: row.order_contact ?? null,
    minOrder: row.min_order ?? null,
    minOrderEur: row.min_order_eur == null ? null : Number(row.min_order_eur),
  };
  if (row.product_count != null) {
    supplier.productCount = Number(row.product_count) || 0;
  }
  return supplier;
}

function mapProductSupplier(row, { includePrice = true } = {}) {
  const base = {
    id: row.id,
    productId: row.product_id,
    supplierId: row.supplier_id,
    supplierName: row.supplier_name ?? undefined,
    purchaseFormat: row.purchase_format,
    purchaseUnitId: row.purchase_unit_id,
    purchaseUnitAbrev: row.purchase_unit_abrev ?? undefined,
    conversionToBase: row.conversion_to_base != null ? Number(row.conversion_to_base) : null,
    purchaseMultiple: row.purchase_multiple != null ? Number(row.purchase_multiple) : null,
    isPreferred: row.is_preferred,
  };
  // Prices are not used in the app (AGENTS.md): never returned.
  if (includePrice) {
    base.supplierSku = row.supplier_sku;
  }
  return base;
}

function mapProduct(row, { includeAdminFields = false } = {}) {
  const product = {
    id: row.id,
    name: row.name,
    unitBaseId: row.unit_base_id,
    unitName: row.unit_name ?? undefined,
    unitAbrev: row.unit_abrev ?? undefined,
    unitCountStep: row.unit_count_step != null ? Number(row.unit_count_step) : 1,
    imgUrl: row.img_url,
    compulsoryDays: (row.compulsory_days || []).map(Number),
    familyId: row.family_id,
    familyName: row.family_name ?? undefined,
    familyColorToken: row.family_color_token ?? undefined,
    isActive: row.is_active,
  };
  if (includeAdminFields) {
    product.minStock = row.min_stock != null ? Number(row.min_stock) : 0;
    product.maxStock = row.max_stock != null ? Number(row.max_stock) : null;
    // target_stock kept in DB but unused / not exposed to the frontend
    product.notes = row.notes;
    product.countOrder = row.count_order != null ? Number(row.count_order) : 0;
    product.hasMovements = Boolean(row.has_movements);
    product.preferredSupplierId = row.preferred_supplier_id ?? null;
    product.preferredSupplierName = row.preferred_supplier_name ?? null;
  }
  return product;
}

async function loadProductRow(client, id) {
  const { rows } = await client.query(
    `SELECT p.id, p.name, p.unit_base_id, p.img_url, p.family_id, p.min_stock, p.max_stock, p.target_stock,
            p.notes, p.is_active, p.compulsory_days, p.count_order,
            u.name AS unit_name, u.abrev AS unit_abrev, u.count_step AS unit_count_step,
            f.name AS family_name, f.color_token AS family_color_token,
            EXISTS (SELECT 1 FROM stock_movements sm WHERE sm.product_id = p.id) AS has_movements,
            pref.supplier_id AS preferred_supplier_id, pref.supplier_name AS preferred_supplier_name
     FROM products p
     LEFT JOIN units u ON u.id = p.unit_base_id
     LEFT JOIN families f ON f.id = p.family_id
     LEFT JOIN LATERAL (
       SELECT ps.supplier_id, sup.name AS supplier_name
       FROM product_suppliers ps
       JOIN suppliers sup ON sup.id = ps.supplier_id
       WHERE ps.product_id = p.id AND ps.is_preferred = TRUE
       LIMIT 1
     ) pref ON TRUE
     WHERE p.id = $1`,
    [id],
  );
  return rows[0] || null;
}

async function loadProductSuppliers(client, productId) {
  const { rows } = await client.query(
    `SELECT ps.*, s.name AS supplier_name, u.abrev AS purchase_unit_abrev
     FROM product_suppliers ps
     JOIN suppliers s ON s.id = ps.supplier_id
     LEFT JOIN units u ON u.id = ps.purchase_unit_id
     WHERE ps.product_id = $1
     ORDER BY ps.is_preferred DESC, s.name ASC`,
    [productId],
  );
  return rows;
}

/**
 * Replace product_suppliers for a product. Unsets previous preferred when a new one is set.
 * Runs inside an existing transaction (client).
 */
async function replaceProductSuppliers(client, productId, links, userId) {
  if (!Array.isArray(links)) {
    throw Object.assign(new Error('Los proveedores del producto deben ser una lista'), { status: 400 });
  }

  const seen = new Set();
  let preferredCount = 0;
  const normalized = [];

  for (const raw of links) {
    const supplierId = raw?.supplierId ? String(raw.supplierId).trim() : '';
    if (!supplierId) {
      throw Object.assign(new Error('Cada vínculo necesita un proveedor'), { status: 400 });
    }
    if (seen.has(supplierId)) {
      throw Object.assign(new Error('No se puede vincular el mismo proveedor dos veces'), { status: 400 });
    }
    seen.add(supplierId);

    const conversionToBase = parseNum(raw.conversionToBase);
    if (!(conversionToBase > 0)) {
      throw Object.assign(new Error('La conversión a unidad base debe ser mayor que 0'), { status: 400 });
    }
    const purchaseMultiple = parseNum(raw.purchaseMultiple ?? 1);
    if (!(purchaseMultiple > 0)) {
      throw Object.assign(new Error('El múltiplo de compra debe ser mayor que 0'), { status: 400 });
    }
    const isPreferred = Boolean(raw.isPreferred);
    if (isPreferred) preferredCount += 1;

    normalized.push({
      supplierId,
      purchaseFormat: raw.purchaseFormat != null ? String(raw.purchaseFormat).trim() || null : null,
      purchaseUnitId: raw.purchaseUnitId || null,
      conversionToBase,
      purchaseMultiple,
      isPreferred,
      supplierSku: raw.supplierSku != null ? String(raw.supplierSku).trim() || null : null,
    });
  }

  if (preferredCount > 1) {
    throw Object.assign(new Error('Solo puede haber un proveedor preferido por producto'), { status: 400 });
  }
  // Every product has a supplier: its preferred link. A single link is the supplier even when it
  // is not marked; several links need one marked as preferred.
  if (normalized.length === 0) {
    throw Object.assign(new Error('Elige el proveedor del producto'), { status: 400 });
  }
  if (preferredCount === 0) {
    if (normalized.length !== 1) {
      throw Object.assign(new Error('Elige el proveedor del producto'), { status: 400 });
    }
    normalized[0].isPreferred = true;
  }

  await client.query('DELETE FROM product_suppliers WHERE product_id = $1', [productId]);

  for (const link of normalized) {
    // Insert non-preferred first conceptually; preferred last is fine with unique index
    // because we deleted all rows first. If isPreferred, insert with false then update,
    // or insert preferred last — delete-all then insert is enough.
    await client.query(
      `INSERT INTO product_suppliers (
         product_id, supplier_id, purchase_format, purchase_unit_id,
         conversion_to_base, purchase_multiple, is_preferred, supplier_sku,
         created_by, updated_by
       ) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$9)`,
      [
        productId,
        link.supplierId,
        link.purchaseFormat,
        link.purchaseUnitId,
        link.conversionToBase,
        link.purchaseMultiple,
        link.isPreferred,
        link.supplierSku,
        userId,
      ],
    );
  }

  return normalized;
}

/**
 * Makes supplierId the product's only preferred supplier, or clears it (supplierId null).
 * Reuses an existing link; otherwise adds a minimal link (conversion 1, no price).
 * Returns { created } so an undo can remove a link it added.
 */
async function setPreferredSupplier(client, productId, supplierId, userId) {
  await client.query(
    `UPDATE product_suppliers SET is_preferred = FALSE, updated_at = now(), updated_by = $2
     WHERE product_id = $1 AND is_preferred = TRUE`,
    [productId, userId],
  );
  if (!supplierId) return { created: false };
  const { rowCount } = await client.query(
    `UPDATE product_suppliers SET is_preferred = TRUE, updated_at = now(), updated_by = $3
     WHERE product_id = $1 AND supplier_id = $2`,
    [productId, supplierId, userId],
  );
  if (rowCount > 0) return { created: false };
  await client.query(
    `INSERT INTO product_suppliers (
       product_id, supplier_id, conversion_to_base, purchase_multiple, is_preferred, created_by, updated_by
     ) VALUES ($1, $2, 1, 1, TRUE, $3, $3)`,
    [productId, supplierId, userId],
  );
  return { created: true };
}

async function reorderByIds(client, table, ids, userId) {
  if (!Array.isArray(ids) || ids.length === 0) {
    throw Object.assign(new Error('La lista de orden es obligatoria'), { status: 400 });
  }
  for (let i = 0; i < ids.length; i++) {
    await client.query(
      `UPDATE ${table} SET sort_order = $1, updated_at = now(), updated_by = $2 WHERE id = $3`,
      [i, userId, ids[i]],
    );
  }
}

// ─── Units ───────────────────────────────────────────────────────────────────

router.get('/units', requireAuth, async (req, res, next) => {
  try {
    const includeInactive = truthyQuery(req.query.inactive) && isAdmin(req);
    const q = String(req.query.q || '').trim();
    const params = [];
    let sql = `SELECT id, name, abrev, sort_order, is_active, count_step FROM units WHERE 1=1`;
    if (!includeInactive) {
      sql += ` AND is_active = TRUE`;
    }
    if (q) {
      params.push(`%${q}%`);
      sql += ` AND (name ILIKE $${params.length} OR abrev ILIKE $${params.length})`;
    }
    sql += ` ORDER BY sort_order ASC, name ASC`;
    const { rows } = await pool.query(sql, params);
    res.json({ units: rows.map(mapUnit) });
  } catch (e) {
    next(e);
  }
});

router.put('/units/reorder', requireAuth, requireAdmin, async (req, res, next) => {
  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    await reorderByIds(client, 'units', req.body?.ids, actorUserId(req));
    await writeAudit({
      actorUserId: actorUserId(req),
      action: ACTIONS.UNIT_REORDERED,
      entityType: 'unit',
      entityId: null,
      metadata: { ids: req.body?.ids },
      req,
    });
    await client.query('COMMIT');
    const { rows } = await pool.query(
      `SELECT id, name, abrev, sort_order, is_active FROM units ORDER BY sort_order ASC, name ASC`,
    );
    res.json({ units: rows.map(mapUnit) });
  } catch (e) {
    await client.query('ROLLBACK');
    if (e.status) return res.status(e.status).json({ error: e.message });
    next(e);
  } finally {
    client.release();
  }
});

router.get('/units/:id', requireAuth, async (req, res, next) => {
  try {
    const { rows } = await pool.query(
      `SELECT id, name, abrev, sort_order, is_active, count_step FROM units WHERE id = $1`,
      [req.params.id],
    );
    if (!rows[0]) return res.status(404).json({ error: 'Unidad no encontrada' });
    res.json({ unit: mapUnit(rows[0]) });
  } catch (e) {
    next(e);
  }
});

router.post('/units', requireAuth, requireAdmin, async (req, res, next) => {
  try {
    const name = String(req.body?.name || '').trim();
    const abrev = String(req.body?.abrev || '').trim();
    const sortOrder = Number.isFinite(Number(req.body?.sortOrder)) ? Number(req.body.sortOrder) : 0;
    if (!name) return res.status(400).json({ error: 'El nombre de la unidad es obligatorio' });
    if (!abrev) return res.status(400).json({ error: 'La abreviatura es obligatoria' });
    const countStep = parseCountStep(req.body?.countStep);
    if (countStep === null) return res.status(400).json({ error: COUNT_STEP_ERROR });

    const { rows } = await pool.query(
      `INSERT INTO units (name, abrev, sort_order, count_step, created_by, updated_by)
       VALUES ($1, $2, $3, $4, $5, $5)
       RETURNING id, name, abrev, sort_order, is_active, count_step`,
      [name, abrev, sortOrder, countStep ?? 1, actorUserId(req)],
    );
    await writeAudit({
      actorUserId: actorUserId(req),
      action: ACTIONS.UNIT_CREATED,
      entityType: 'unit',
      entityId: rows[0].id,
      metadata: { name, abrev },
      req,
    });
    res.status(201).json({ unit: mapUnit(rows[0]) });
  } catch (e) {
    if (e.code === '23505') return res.status(409).json({ error: 'Ya existe una unidad con ese nombre' });
    next(e);
  }
});

router.patch('/units/:id', requireAuth, requireAdmin, async (req, res, next) => {
  try {
    const { rows: existing } = await pool.query(`SELECT * FROM units WHERE id = $1`, [req.params.id]);
    if (!existing[0]) return res.status(404).json({ error: 'Unidad no encontrada' });

    const name = req.body?.name !== undefined ? String(req.body.name).trim() : existing[0].name;
    const abrev = req.body?.abrev !== undefined ? String(req.body.abrev).trim() : existing[0].abrev;
    const sortOrder =
      req.body?.sortOrder !== undefined && Number.isFinite(Number(req.body.sortOrder))
        ? Number(req.body.sortOrder)
        : existing[0].sort_order;
    const isActive =
      req.body?.isActive !== undefined ? Boolean(req.body.isActive) : existing[0].is_active;

    if (!name) return res.status(400).json({ error: 'El nombre de la unidad es obligatorio' });
    if (!abrev) return res.status(400).json({ error: 'La abreviatura es obligatoria' });

    const parsedStep = parseCountStep(req.body?.countStep);
    if (parsedStep === null) return res.status(400).json({ error: COUNT_STEP_ERROR });
    const countStep = parsedStep ?? Number(existing[0].count_step ?? 1);

    if (existing[0].is_active && isActive === false) {
      const inUse = await countActiveProductsUsingUnit(pool, req.params.id);
      if (inUse > 0) {
        return res.status(409).json({ error: inUseByProductsError(inUse) });
      }
    }

    const { rows } = await pool.query(
      `UPDATE units
       SET name = $1, abrev = $2, sort_order = $3, is_active = $4, count_step = $5,
           updated_at = now(), updated_by = $6
       WHERE id = $7
       RETURNING id, name, abrev, sort_order, is_active, count_step`,
      [name, abrev, sortOrder, isActive, countStep, actorUserId(req), req.params.id],
    );
    await writeAudit({
      actorUserId: actorUserId(req),
      action: ACTIONS.UNIT_UPDATED,
      entityType: 'unit',
      entityId: rows[0].id,
      metadata: { name, abrev, isActive, countStep },
      req,
    });
    res.json({ unit: mapUnit(rows[0]) });
  } catch (e) {
    if (e.code === '23505') return res.status(409).json({ error: 'Ya existe una unidad con ese nombre' });
    next(e);
  }
});

router.delete('/units/:id', requireAuth, requireAdmin, async (req, res, next) => {
  try {
    const inUse = await countActiveProductsUsingUnit(pool, req.params.id);
    if (inUse > 0) {
      return res.status(409).json({ error: inUseByProductsError(inUse) });
    }
    const { rows } = await pool.query(
      `UPDATE units SET is_active = FALSE, updated_at = now(), updated_by = $1
       WHERE id = $2 AND is_active = TRUE
       RETURNING id, name, abrev, sort_order, is_active`,
      [actorUserId(req), req.params.id],
    );
    if (!rows[0]) return res.status(404).json({ error: 'Unidad no encontrada' });
    await writeAudit({
      actorUserId: actorUserId(req),
      action: ACTIONS.UNIT_DEACTIVATED,
      entityType: 'unit',
      entityId: rows[0].id,
      metadata: { name: rows[0].name },
      req,
    });
    res.json({ unit: mapUnit(rows[0]) });
  } catch (e) {
    next(e);
  }
});

// ─── Families ────────────────────────────────────────────────────────────────

router.get('/families', requireAuth, async (req, res, next) => {
  try {
    const includeInactive = truthyQuery(req.query.inactive) && isAdmin(req);
    const q = String(req.query.q || '').trim();
    const params = [];
    let sql = `SELECT id, name, color_token, sort_order, is_active FROM families WHERE 1=1`;
    if (!includeInactive) sql += ` AND is_active = TRUE`;
    if (q) {
      params.push(`%${q}%`);
      sql += ` AND name ILIKE $${params.length}`;
    }
    sql += ` ORDER BY sort_order ASC, name ASC`;
    const { rows } = await pool.query(sql, params);
    res.json({ families: rows.map(mapFamily) });
  } catch (e) {
    next(e);
  }
});

router.put('/families/reorder', requireAuth, requireAdmin, async (req, res, next) => {
  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    await reorderByIds(client, 'families', req.body?.ids, actorUserId(req));
    await writeAudit({
      actorUserId: actorUserId(req),
      action: ACTIONS.FAMILY_REORDERED,
      entityType: 'family',
      entityId: null,
      metadata: { ids: req.body?.ids },
      req,
    });
    await client.query('COMMIT');
    const { rows } = await pool.query(
      `SELECT id, name, color_token, sort_order, is_active FROM families ORDER BY sort_order ASC, name ASC`,
    );
    res.json({ families: rows.map(mapFamily) });
  } catch (e) {
    await client.query('ROLLBACK');
    if (e.status) return res.status(e.status).json({ error: e.message });
    next(e);
  } finally {
    client.release();
  }
});

router.get('/families/:id', requireAuth, async (req, res, next) => {
  try {
    const { rows } = await pool.query(
      `SELECT id, name, color_token, sort_order, is_active FROM families WHERE id = $1`,
      [req.params.id],
    );
    if (!rows[0]) return res.status(404).json({ error: 'Familia no encontrada' });
    res.json({ family: mapFamily(rows[0]) });
  } catch (e) {
    next(e);
  }
});

router.post('/families', requireAuth, requireAdmin, async (req, res, next) => {
  try {
    const name = String(req.body?.name || '').trim();
    const colorToken = String(req.body?.colorToken || 'oliva').trim();
    const sortOrder = Number.isFinite(Number(req.body?.sortOrder)) ? Number(req.body.sortOrder) : 0;
    if (!name) return res.status(400).json({ error: 'El nombre de la familia es obligatorio' });
    if (!COLOR_TOKENS.has(colorToken)) {
      return res.status(400).json({ error: 'El color debe ser un token de marca válido' });
    }

    const { rows } = await pool.query(
      `INSERT INTO families (name, color_token, sort_order, created_by, updated_by)
       VALUES ($1, $2, $3, $4, $4)
       RETURNING id, name, color_token, sort_order, is_active`,
      [name, colorToken, sortOrder, actorUserId(req)],
    );
    await writeAudit({
      actorUserId: actorUserId(req),
      action: ACTIONS.FAMILY_CREATED,
      entityType: 'family',
      entityId: rows[0].id,
      metadata: { name, colorToken },
      req,
    });
    res.status(201).json({ family: mapFamily(rows[0]) });
  } catch (e) {
    if (e.code === '23505') return res.status(409).json({ error: 'Ya existe una familia con ese nombre' });
    next(e);
  }
});

router.patch('/families/:id', requireAuth, requireAdmin, async (req, res, next) => {
  try {
    const { rows: existing } = await pool.query(`SELECT * FROM families WHERE id = $1`, [req.params.id]);
    if (!existing[0]) return res.status(404).json({ error: 'Familia no encontrada' });

    const name = req.body?.name !== undefined ? String(req.body.name).trim() : existing[0].name;
    const colorToken =
      req.body?.colorToken !== undefined
        ? String(req.body.colorToken).trim()
        : existing[0].color_token;
    const sortOrder =
      req.body?.sortOrder !== undefined && Number.isFinite(Number(req.body.sortOrder))
        ? Number(req.body.sortOrder)
        : existing[0].sort_order;
    const isActive =
      req.body?.isActive !== undefined ? Boolean(req.body.isActive) : existing[0].is_active;

    if (!name) return res.status(400).json({ error: 'El nombre de la familia es obligatorio' });
    if (!COLOR_TOKENS.has(colorToken)) {
      return res.status(400).json({ error: 'El color debe ser un token de marca válido' });
    }

    if (existing[0].is_active && isActive === false) {
      const inUse = await countActiveProductsUsingFamily(pool, req.params.id);
      if (inUse > 0) {
        return res.status(409).json({ error: inUseByProductsError(inUse) });
      }
    }

    const { rows } = await pool.query(
      `UPDATE families
       SET name = $1, color_token = $2, sort_order = $3, is_active = $4,
           updated_at = now(), updated_by = $5
       WHERE id = $6
       RETURNING id, name, color_token, sort_order, is_active`,
      [name, colorToken, sortOrder, isActive, actorUserId(req), req.params.id],
    );
    await writeAudit({
      actorUserId: actorUserId(req),
      action: ACTIONS.FAMILY_UPDATED,
      entityType: 'family',
      entityId: rows[0].id,
      metadata: { name, colorToken, isActive },
      req,
    });
    res.json({ family: mapFamily(rows[0]) });
  } catch (e) {
    if (e.code === '23505') return res.status(409).json({ error: 'Ya existe una familia con ese nombre' });
    next(e);
  }
});

router.delete('/families/:id', requireAuth, requireAdmin, async (req, res, next) => {
  try {
    const inUse = await countActiveProductsUsingFamily(pool, req.params.id);
    if (inUse > 0) {
      return res.status(409).json({ error: inUseByProductsError(inUse) });
    }
    const { rows } = await pool.query(
      `UPDATE families SET is_active = FALSE, updated_at = now(), updated_by = $1
       WHERE id = $2 AND is_active = TRUE
       RETURNING id, name, color_token, sort_order, is_active`,
      [actorUserId(req), req.params.id],
    );
    if (!rows[0]) return res.status(404).json({ error: 'Familia no encontrada' });
    await writeAudit({
      actorUserId: actorUserId(req),
      action: ACTIONS.FAMILY_DEACTIVATED,
      entityType: 'family',
      entityId: rows[0].id,
      metadata: { name: rows[0].name },
      req,
    });
    res.json({ family: mapFamily(rows[0]) });
  } catch (e) {
    next(e);
  }
});

// ─── Suppliers ───────────────────────────────────────────────────────────────

router.get('/suppliers', requireAuth, async (req, res, next) => {
  try {
    const includeInactive = truthyQuery(req.query.inactive) && isAdmin(req);
    const q = String(req.query.q || '').trim();
    const params = [];
    let sql = `SELECT s.id, s.name, s.contact_name, s.phone, s.whatsapp, s.email, s.website,
                      s.order_notes, s.is_active, s.delivery_days, s.lead_days,
                      s.cutoff_time::text AS cutoff_time, s.order_method, s.order_contact, s.min_order, s.min_order_eur,
                      (SELECT COUNT(*)::int
                         FROM product_suppliers ps
                         JOIN products p ON p.id = ps.product_id
                        WHERE ps.supplier_id = s.id AND p.is_active = TRUE) AS product_count
               FROM suppliers s WHERE 1=1`;
    if (!includeInactive) sql += ` AND s.is_active = TRUE`;
    if (q) {
      params.push(`%${q}%`);
      sql += ` AND (s.name ILIKE $${params.length} OR s.contact_name ILIKE $${params.length}
                    OR s.email ILIKE $${params.length} OR s.phone ILIKE $${params.length}
                    OR s.whatsapp ILIKE $${params.length})`;
    }
    sql += ` ORDER BY s.name ASC`;
    const { rows } = await pool.query(sql, params);
    res.json({ suppliers: rows.map(mapSupplier) });
  } catch (e) {
    next(e);
  }
});

router.get('/suppliers/:id', requireAuth, async (req, res, next) => {
  try {
    const { rows } = await pool.query(
      `SELECT id, name, contact_name, phone, whatsapp, email, website, order_notes, is_active,
              delivery_days, lead_days, cutoff_time::text AS cutoff_time, order_method, order_contact, min_order, min_order_eur
       FROM suppliers WHERE id = $1`,
      [req.params.id],
    );
    if (!rows[0]) return res.status(404).json({ error: 'Proveedor no encontrado' });

    const products = await pool.query(
      `SELECT p.id, p.name, p.is_active AS "isActive", ps.is_preferred AS "isPreferred"
       FROM product_suppliers ps
       JOIN products p ON p.id = ps.product_id
       WHERE ps.supplier_id = $1
       ORDER BY p.name ASC`,
      [req.params.id],
    );

    res.json({
      supplier: mapSupplier(rows[0]),
      products: products.rows,
    });
  } catch (e) {
    next(e);
  }
});

router.post('/suppliers', requireAuth, requireAdmin, async (req, res, next) => {
  try {
    const name = String(req.body?.name || '').trim();
    if (!name) return res.status(400).json({ error: 'El nombre del proveedor es obligatorio' });
    const contactName =
      req.body?.contactName != null ? String(req.body.contactName).trim() || null : null;
    const phone = req.body?.phone != null ? String(req.body.phone).trim() || null : null;
    const whatsapp =
      req.body?.whatsapp != null ? String(req.body.whatsapp).trim() || null : null;
    const email = req.body?.email != null ? String(req.body.email).trim() || null : null;
    const website =
      req.body?.website != null ? String(req.body.website).trim() || null : null;
    const orderNotes =
      req.body?.orderNotes != null ? String(req.body.orderNotes).trim() || null : null;

    const settings = parseOrderSettings(req.body || {});
    if (settings.error) return res.status(400).json({ error: settings.error });
    const o = settings.values;
    const { rows } = await pool.query(
      `INSERT INTO suppliers (
         name, contact_name, phone, whatsapp, email, website, order_notes, created_by, updated_by,
         delivery_days, lead_days, cutoff_time, order_method, order_contact, min_order, min_order_eur
       ) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $8, $9::smallint[], $10, $11::time, $12, $13, $14, $15)
       RETURNING id, name, contact_name, phone, whatsapp, email, website, order_notes, is_active,
              delivery_days, lead_days, cutoff_time::text AS cutoff_time, order_method, order_contact, min_order, min_order_eur`,
      [
        name, contactName, phone, whatsapp, email, website, orderNotes, actorUserId(req),
        o.deliveryDays, o.leadDays, o.cutoffTime, o.orderMethod, o.orderContact, o.minOrder, o.minOrderEur,
      ],
    );
    await writeAudit({
      actorUserId: actorUserId(req),
      action: ACTIONS.SUPPLIER_CREATED,
      entityType: 'supplier',
      entityId: rows[0].id,
      metadata: { name },
      req,
    });
    res.status(201).json({ supplier: mapSupplier(rows[0]) });
  } catch (e) {
    if (e.code === '23505') return res.status(409).json({ error: 'Ya existe un proveedor con ese nombre' });
    next(e);
  }
});

router.patch('/suppliers/:id', requireAuth, requireAdmin, async (req, res, next) => {
  try {
    const { rows: existing } = await pool.query(`SELECT * FROM suppliers WHERE id = $1`, [
      req.params.id,
    ]);
    if (!existing[0]) return res.status(404).json({ error: 'Proveedor no encontrado' });

    const name = req.body?.name !== undefined ? String(req.body.name).trim() : existing[0].name;
    if (!name) return res.status(400).json({ error: 'El nombre del proveedor es obligatorio' });
    const contactName =
      req.body?.contactName !== undefined
        ? String(req.body.contactName || '').trim() || null
        : existing[0].contact_name;
    const phone =
      req.body?.phone !== undefined
        ? String(req.body.phone || '').trim() || null
        : existing[0].phone;
    const whatsapp =
      req.body?.whatsapp !== undefined
        ? String(req.body.whatsapp || '').trim() || null
        : existing[0].whatsapp;
    const email =
      req.body?.email !== undefined
        ? String(req.body.email || '').trim() || null
        : existing[0].email;
    const website =
      req.body?.website !== undefined
        ? String(req.body.website || '').trim() || null
        : existing[0].website;
    const orderNotes =
      req.body?.orderNotes !== undefined
        ? String(req.body.orderNotes || '').trim() || null
        : existing[0].order_notes;
    const isActive =
      req.body?.isActive !== undefined ? Boolean(req.body.isActive) : existing[0].is_active;

    const settings = parseOrderSettings(req.body || {}, existing[0]);
    if (settings.error) return res.status(400).json({ error: settings.error });
    const o = settings.values;
    const { rows } = await pool.query(
      `UPDATE suppliers
       SET name = $1, contact_name = $2, phone = $3, whatsapp = $4, email = $5, website = $6,
           order_notes = $7, is_active = $8, updated_at = now(), updated_by = $9,
           delivery_days = $11::smallint[], lead_days = $12, cutoff_time = $13::time,
           order_method = $14, order_contact = $15, min_order = $16, min_order_eur = $17
       WHERE id = $10
       RETURNING id, name, contact_name, phone, whatsapp, email, website, order_notes, is_active,
              delivery_days, lead_days, cutoff_time::text AS cutoff_time, order_method, order_contact, min_order, min_order_eur`,
      [
        name,
        contactName,
        phone,
        whatsapp,
        email,
        website,
        orderNotes,
        isActive,
        actorUserId(req),
        req.params.id,
        o.deliveryDays,
        o.leadDays,
        o.cutoffTime,
        o.orderMethod,
        o.orderContact,
        o.minOrder,
        o.minOrderEur,
      ],
    );
    await writeAudit({
      actorUserId: actorUserId(req),
      action: ACTIONS.SUPPLIER_UPDATED,
      entityType: 'supplier',
      entityId: rows[0].id,
      metadata: { name, isActive },
      req,
    });
    res.json({ supplier: mapSupplier(rows[0]) });
  } catch (e) {
    if (e.code === '23505') return res.status(409).json({ error: 'Ya existe un proveedor con ese nombre' });
    next(e);
  }
});

router.delete('/suppliers/:id', requireAuth, requireAdmin, async (req, res, next) => {
  try {
    const { rows } = await pool.query(
      `UPDATE suppliers SET is_active = FALSE, updated_at = now(), updated_by = $1
       WHERE id = $2 AND is_active = TRUE
       RETURNING id, name, contact_name, phone, whatsapp, email, website, order_notes, is_active,
              delivery_days, lead_days, cutoff_time::text AS cutoff_time, order_method, order_contact, min_order, min_order_eur`,
      [actorUserId(req), req.params.id],
    );
    if (!rows[0]) return res.status(404).json({ error: 'Proveedor no encontrado' });
    await writeAudit({
      actorUserId: actorUserId(req),
      action: ACTIONS.SUPPLIER_DEACTIVATED,
      entityType: 'supplier',
      entityId: rows[0].id,
      metadata: { name: rows[0].name },
      req,
    });
    res.json({ supplier: mapSupplier(rows[0]) });
  } catch (e) {
    next(e);
  }
});

/**
 * Merge duplicate supplier into another: reassign product_suppliers, then deactivate source.
 * Body: { intoSupplierId }
 */
router.post('/suppliers/:id/merge', requireAuth, requireAdmin, async (req, res, next) => {
  const client = await pool.connect();
  try {
    const sourceId = String(req.params.id);
    const intoId = String(req.body?.intoSupplierId || '').trim();
    if (!intoId) return res.status(400).json({ error: 'Elige el proveedor destino' });
    if (intoId === sourceId) {
      return res.status(400).json({ error: 'No puedes fusionar un proveedor consigo mismo' });
    }

    await client.query('BEGIN');
    const { rows: sources } = await client.query(`SELECT * FROM suppliers WHERE id = $1 FOR UPDATE`, [
      sourceId,
    ]);
    const { rows: targets } = await client.query(`SELECT * FROM suppliers WHERE id = $1 FOR UPDATE`, [
      intoId,
    ]);
    if (!sources[0]) {
      await client.query('ROLLBACK');
      return res.status(404).json({ error: 'Proveedor no encontrado' });
    }
    if (!targets[0] || targets[0].is_active === false) {
      await client.query('ROLLBACK');
      return res.status(404).json({ error: 'Proveedor destino no encontrado' });
    }

    const { rows: links } = await client.query(
      `SELECT product_id, is_preferred
       FROM product_suppliers WHERE supplier_id = $1`,
      [sourceId],
    );

    let moved = 0;
    let skipped = 0;
    for (const link of links) {
      const { rows: existing } = await client.query(
        `SELECT product_id, is_preferred FROM product_suppliers
         WHERE product_id = $1 AND supplier_id = $2`,
        [link.product_id, intoId],
      );
      if (existing[0]) {
        if (link.is_preferred && !existing[0].is_preferred) {
          await client.query(
            `UPDATE product_suppliers SET is_preferred = FALSE WHERE product_id = $1 AND is_preferred = TRUE`,
            [link.product_id],
          );
          await client.query(
            `UPDATE product_suppliers SET is_preferred = TRUE WHERE product_id = $1 AND supplier_id = $2`,
            [link.product_id, intoId],
          );
        }
        await client.query(
          `DELETE FROM product_suppliers WHERE product_id = $1 AND supplier_id = $2`,
          [link.product_id, sourceId],
        );
        skipped += 1;
      } else {
        await client.query(
          `UPDATE product_suppliers SET supplier_id = $1 WHERE product_id = $2 AND supplier_id = $3`,
          [intoId, link.product_id, sourceId],
        );
        moved += 1;
      }
    }

    // Fill empty contact fields on the keeper from the duplicate being absorbed.
    const empty = (v) => v == null || String(v).trim() === '';
    const keep = targets[0];
    const dup = sources[0];
    const filled = {
      contact_name: empty(keep.contact_name) ? dup.contact_name : keep.contact_name,
      phone: empty(keep.phone) ? dup.phone : keep.phone,
      whatsapp: empty(keep.whatsapp) ? dup.whatsapp : keep.whatsapp,
      email: empty(keep.email) ? dup.email : keep.email,
      website: empty(keep.website) ? dup.website : keep.website,
      order_notes: empty(keep.order_notes) ? dup.order_notes : keep.order_notes,
    };
    const { rows: keptRows } = await client.query(
      `UPDATE suppliers
       SET contact_name = $1, phone = $2, whatsapp = $3, email = $4, website = $5,
           order_notes = $6, updated_at = now(), updated_by = $7
       WHERE id = $8
       RETURNING id, name, contact_name, phone, whatsapp, email, website, order_notes, is_active,
              delivery_days, lead_days, cutoff_time::text AS cutoff_time, order_method, order_contact, min_order, min_order_eur`,
      [
        filled.contact_name,
        filled.phone,
        filled.whatsapp,
        filled.email,
        filled.website,
        filled.order_notes,
        actorUserId(req),
        intoId,
      ],
    );

    const { rows: deactivated } = await client.query(
      `UPDATE suppliers SET is_active = FALSE, updated_at = now(), updated_by = $1
       WHERE id = $2
       RETURNING id, name, contact_name, phone, whatsapp, email, website, order_notes, is_active,
              delivery_days, lead_days, cutoff_time::text AS cutoff_time, order_method, order_contact, min_order, min_order_eur`,
      [actorUserId(req), sourceId],
    );

    await writeAudit({
      actorUserId: actorUserId(req),
      action: ACTIONS.SUPPLIER_MERGED,
      entityType: 'supplier',
      entityId: sourceId,
      metadata: {
        intoSupplierId: intoId,
        intoName: targets[0].name,
        sourceName: sources[0].name,
        moved,
        skipped,
        contactFilled: true,
      },
      req,
    });

    await client.query('COMMIT');
    res.json({
      supplier: mapSupplier(deactivated[0]),
      intoSupplier: mapSupplier(keptRows[0]),
      moved,
      skipped,
    });
  } catch (e) {
    try {
      await client.query('ROLLBACK');
    } catch {
      /* ignore */
    }
    next(e);
  } finally {
    client.release();
  }
});

// ─── Products ────────────────────────────────────────────────────────────────

router.get('/products', requireAuth, async (req, res, next) => {
  try {
    const q = String(req.query.q || '').trim();
    const familyId = req.query.familyId ? String(req.query.familyId) : null;
    const includeInactive = truthyQuery(req.query.inactive) && isAdmin(req);
    const adminView = isAdmin(req);
    // Guide picker uses ?q= with a small limit; admin list can request more via limit=
    const limitRaw = Number(req.query.limit);
    const limit = Number.isFinite(limitRaw)
      ? Math.min(Math.max(Math.trunc(limitRaw), 1), 500)
      : q && !adminView
        ? 40
        : 200;

    const params = [];
    let sql = `SELECT p.id, p.name, p.unit_base_id, p.img_url, p.family_id, p.min_stock, p.max_stock,
                      p.target_stock, p.notes, p.is_active, p.compulsory_days,
                      p.count_order,
                      u.name AS unit_name, u.abrev AS unit_abrev, u.count_step AS unit_count_step,
                      f.name AS family_name, f.color_token AS family_color_token,
                      EXISTS (SELECT 1 FROM stock_movements sm WHERE sm.product_id = p.id) AS has_movements,
                      pref.supplier_id AS preferred_supplier_id, pref.supplier_name AS preferred_supplier_name
               FROM products p
               LEFT JOIN units u ON u.id = p.unit_base_id
               LEFT JOIN families f ON f.id = p.family_id
               LEFT JOIN LATERAL (
                 SELECT ps.supplier_id, sup.name AS supplier_name
                 FROM product_suppliers ps
                 JOIN suppliers sup ON sup.id = ps.supplier_id
                 WHERE ps.product_id = p.id AND ps.is_preferred = TRUE
                 LIMIT 1
               ) pref ON TRUE
               WHERE 1=1`;
    if (!includeInactive) {
      sql += ` AND p.is_active = TRUE`;
    }
    if (q) {
      params.push(`%${q}%`);
      sql += ` AND p.name ILIKE $${params.length}`;
    }
    if (familyId) {
      params.push(familyId);
      sql += ` AND p.family_id = $${params.length}`;
    }
    params.push(limit);
    sql += ` ORDER BY p.count_order ASC, p.name ASC LIMIT $${params.length}`;

    const { rows } = await pool.query(sql, params);
    res.json({
      products: rows.map((r) => mapProduct(r, { includeAdminFields: adminView })),
    });
  } catch (e) {
    next(e);
  }
});


router.put('/products/order', requireAuth, requireAdmin, async (req, res, next) => {
  const client = await pool.connect();
  try {
    const ids = Array.isArray(req.body?.ids) ? req.body.ids.map(String) : null;
    if (!ids || ids.length === 0) {
      return res.status(400).json({ error: 'Indica la lista de productos en orden' });
    }
    await client.query('BEGIN');
    for (let i = 0; i < ids.length; i++) {
      await client.query(
        `UPDATE products SET count_order = $1, updated_at = now(), updated_by = $2 WHERE id = $3`,
        [i, actorUserId(req), ids[i]],
      );
    }
    await writeAudit({
      actorUserId: actorUserId(req),
      action: ACTIONS.PRODUCT_UPDATED,
      entityType: 'product',
      entityId: null,
      metadata: { reorder: true, count: ids.length },
      req,
    });
    await client.query('COMMIT');
    res.json({ ok: true, count: ids.length });
  } catch (e) {
    await client.query('ROLLBACK');
    next(e);
  } finally {
    client.release();
  }
});

function photoUploadSingle(req, res, next) {
  photoUpload.single('photo')(req, res, (err) => {
    if (!err) return next();
    const status = err.status || (err instanceof multer.MulterError ? 400 : 400);
    return res.status(status).json({
      error: err.message || 'Solo se aceptan fotos (JPG, PNG, WebP o HEIC).',
    });
  });
}

router.post(
  '/products/photo',
  requireAuth,
  requireAdmin,
  photoUploadSingle,
  async (req, res, next) => {
    try {
      if (!req.file?.buffer) {
        return res.status(400).json({ error: 'Adjunta una foto (campo photo)' });
      }
      const uploaded = await uploadProductPhoto(req.file.buffer, req.file.originalname);
      res.status(201).json({ imgUrl: uploaded.url, publicId: uploaded.publicId });
    } catch (e) {
      if (e.status) return res.status(e.status).json({ error: e.message });
      next(e);
    }
  },
);

router.get('/products/:id', requireAuth, async (req, res, next) => {
  try {
    const row = await loadProductRow(pool, req.params.id);
    if (!row) return res.status(404).json({ error: 'Producto no encontrado' });

    const adminView = isAdmin(req);
    const product = mapProduct(row, { includeAdminFields: adminView });

    if (adminView) {
      const suppliers = await loadProductSuppliers(pool, req.params.id);
      product.suppliers = suppliers.map((s) => mapProductSupplier(s, { includePrice: true }));
    }

    res.json({ product });
  } catch (e) {
    next(e);
  }
});

/**
 * Bulk "Días obligatorios…": { productIds, compulsoryDays } sets the same days on several
 * products; { items: [{ productId, compulsoryDays }] } restores per-product values (undo).
 * Returns the previous values so the client can undo.
 */
router.post('/products/compulsory-days', requireAuth, requireAdmin, async (req, res, next) => {
  const client = await pool.connect();
  try {
    let items;
    if (Array.isArray(req.body?.items)) {
      items = req.body.items.map((it) => ({
        productId: it?.productId,
        days: parseCompulsoryDays(it?.compulsoryDays),
      }));
    } else {
      const days = parseCompulsoryDays(req.body?.compulsoryDays);
      const ids = Array.isArray(req.body?.productIds) ? req.body.productIds : [];
      items = ids.map((productId) => ({ productId, days }));
    }
    if (items.length === 0) {
      return res.status(400).json({ error: 'Elige al menos un producto' });
    }
    if (items.some((it) => !it.productId || !Array.isArray(it.days))) {
      return res.status(400).json({ error: COMPULSORY_DAYS_ERROR });
    }

    await client.query('BEGIN');
    const ids = items.map((it) => it.productId);
    const { rows: before } = await client.query(
      `SELECT id, compulsory_days FROM products WHERE id = ANY ($1::uuid[]) FOR UPDATE`,
      [ids],
    );
    if (before.length !== new Set(ids).size) {
      await client.query('ROLLBACK');
      return res.status(404).json({ error: 'Producto no encontrado' });
    }
    for (const it of items) {
      await client.query(
        `UPDATE products SET compulsory_days = $1, edited_at = now(), updated_at = now(), updated_by = $2
         WHERE id = $3`,
        [it.days, actorUserId(req), it.productId],
      );
    }
    await writeAudit({
      actorUserId: actorUserId(req),
      action: ACTIONS.PRODUCT_UPDATED,
      entityType: 'product',
      entityId: null,
      metadata: { bulkCompulsoryDays: items.map((it) => ({ productId: it.productId, days: it.days })) },
      req,
    });
    await client.query('COMMIT');
    res.json({
      updated: items.length,
      previous: before.map((r) => ({ productId: r.id, compulsoryDays: (r.compulsory_days || []).map(Number) })),
    });
  } catch (e) {
    await client.query('ROLLBACK').catch(() => {});
    if (e.code === '22P02') return res.status(400).json({ error: 'Producto no válido' });
    next(e);
  } finally {
    client.release();
  }
});

/**
 * Bulk "Asignar proveedor": { productIds, supplierId } makes one active supplier the preferred
 * supplier of several products. Undo: { items: [{ productId, supplierId|null }], removeLinks:
 * [{ productId, supplierId }] } restores each previous preferred supplier (or none) and removes
 * the links the assign added. Never writes a price.
 */
router.post('/products/preferred-supplier', requireAuth, requireAdmin, async (req, res, next) => {
  const client = await pool.connect();
  try {
    const undo = Array.isArray(req.body?.items);
    let items;
    if (undo) {
      items = req.body.items.map((it) => ({
        productId: it?.productId ? String(it.productId) : '',
        supplierId: it?.supplierId ? String(it.supplierId) : null,
      }));
    } else {
      const supplierId = req.body?.supplierId ? String(req.body.supplierId) : '';
      if (!supplierId) return res.status(400).json({ error: 'Elige un proveedor' });
      const ids = Array.isArray(req.body?.productIds) ? req.body.productIds : [];
      items = ids.map((productId) => ({ productId: String(productId), supplierId }));
    }
    if (items.length === 0) return res.status(400).json({ error: 'Elige al menos un producto' });
    if (items.some((it) => !it.productId)) return res.status(400).json({ error: 'Producto no válido' });
    const removeLinks = undo && Array.isArray(req.body?.removeLinks) ? req.body.removeLinks : [];

    await client.query('BEGIN');
    const ids = [...new Set(items.map((it) => it.productId))];
    const { rows: found } = await client.query(
      `SELECT id FROM products WHERE id = ANY ($1::uuid[]) FOR UPDATE`,
      [ids],
    );
    if (found.length !== ids.length) {
      await client.query('ROLLBACK');
      return res.status(404).json({ error: 'Producto no encontrado' });
    }
    const supplierIds = [...new Set(items.map((it) => it.supplierId).filter(Boolean))];
    if (supplierIds.length) {
      const { rows: sups } = await client.query(
        `SELECT id, is_active FROM suppliers WHERE id = ANY ($1::uuid[])`,
        [supplierIds],
      );
      if (sups.length !== supplierIds.length) {
        await client.query('ROLLBACK');
        return res.status(404).json({ error: 'Proveedor no encontrado' });
      }
      // Undo may restore a supplier that was deactivated meanwhile; a new assign may not.
      if (!undo && sups.some((r) => !r.is_active)) {
        await client.query('ROLLBACK');
        return res.status(400).json({ error: 'Ese proveedor está desactivado' });
      }
    }
    const { rows: before } = await client.query(
      `SELECT p.id AS product_id, ps.supplier_id
       FROM products p
       LEFT JOIN product_suppliers ps ON ps.product_id = p.id AND ps.is_preferred = TRUE
       WHERE p.id = ANY ($1::uuid[])`,
      [ids],
    );
    const userId = actorUserId(req);
    const created = [];
    for (const it of items) {
      const r = await setPreferredSupplier(client, it.productId, it.supplierId, userId);
      if (r.created) created.push({ productId: it.productId, supplierId: it.supplierId });
    }
    for (const link of removeLinks) {
      if (!link?.productId || !link?.supplierId) continue;
      await client.query(
        `DELETE FROM product_suppliers
         WHERE product_id = $1 AND supplier_id = $2 AND is_preferred = FALSE`,
        [String(link.productId), String(link.supplierId)],
      );
    }
    await writeAudit({
      actorUserId: userId,
      action: ACTIONS.PRODUCT_UPDATED,
      entityType: 'product',
      entityId: null,
      metadata: { bulkPreferredSupplier: items, undo },
      req,
    });
    await client.query('COMMIT');
    res.json({
      updated: items.length,
      previous: before.map((r) => ({ productId: r.product_id, supplierId: r.supplier_id ?? null })),
      created,
    });
  } catch (e) {
    await client.query('ROLLBACK').catch(() => {});
    if (e.code === '22P02') return res.status(400).json({ error: 'Producto o proveedor no válido' });
    next(e);
  } finally {
    client.release();
  }
});

router.post('/products', requireAuth, requireAdmin, async (req, res, next) => {
  const client = await pool.connect();
  try {
    const name = String(req.body?.name || '').trim();
    if (!name) return res.status(400).json({ error: 'El nombre del producto es obligatorio' });
    const reserved = assertAllowedEntityName(name);
    if (!reserved.ok) return res.status(reserved.status).json({ error: reserved.error });

    const unitBaseId = req.body?.unitBaseId || null;
    const familyId = req.body?.familyId || null;
    const imgUrl = req.body?.imgUrl != null ? String(req.body.imgUrl).trim() || null : null;
    const parsedDays = parseCompulsoryDays(req.body?.compulsoryDays);
    if (parsedDays === null) return res.status(400).json({ error: COMPULSORY_DAYS_ERROR });
    const compulsoryDays = parsedDays === undefined ? ALL_DAYS : parsedDays;
    const countOrder = parseCountOrder(req.body?.countOrder, 0);
    if (countOrder === null) return res.status(400).json({ error: 'El orden de recorrido no es válido' });
    const notes = req.body?.notes != null ? String(req.body.notes).trim() || null : null;
    const minStock = parseNum(req.body?.minStock ?? 0);
    const targetStock = 0; // column retained; unused in product UI
    if (!(minStock >= 0)) return res.status(400).json({ error: 'El stock mínimo no puede ser negativo' });
    const maxStock = parseMaxStock(req.body?.maxStock);
    if (maxStock === INVALID) return res.status(400).json({ error: MAX_STOCK_ERROR });
    if (maxStock != null && !(maxStock > minStock)) return res.status(400).json({ error: MAX_ABOVE_MIN_ERROR });

    await client.query('BEGIN');
    const { rows } = await client.query(
      `INSERT INTO products (
         name, unit_base_id, family_id, img_url, min_stock, target_stock, notes,
         compulsory_days, count_order, max_stock, created_by, updated_by
       ) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$11)
       RETURNING id`,
      [
        name,
        unitBaseId,
        familyId,
        imgUrl,
        minStock,
        targetStock,
        notes,
        compulsoryDays,
        countOrder,
        maxStock,
        actorUserId(req),
      ],
    );
    const id = rows[0].id;

    // A new product needs its supplier (replaceProductSuppliers checks the links).
    await replaceProductSuppliers(client, id, Array.isArray(req.body?.suppliers) ? req.body.suppliers : [], actorUserId(req));

    await writeAudit({
      actorUserId: actorUserId(req),
      action: ACTIONS.PRODUCT_CREATED,
      entityType: 'product',
      entityId: id,
      metadata: { name },
      req,
    });
    await client.query('COMMIT');

    const row = await loadProductRow(pool, id);
    const suppliers = await loadProductSuppliers(pool, id);
    const product = mapProduct(row, { includeAdminFields: true });
    product.suppliers = suppliers.map((s) => mapProductSupplier(s));
    res.status(201).json({ product });
  } catch (e) {
    await client.query('ROLLBACK');
    if (e.status) return res.status(e.status).json({ error: e.message });
    if (e.code === '23505') return res.status(409).json({ error: 'Ya existe un producto con ese nombre' });
    if (e.code === '23503') return res.status(400).json({ error: 'Referencia inválida (familia, unidad o proveedor)' });
    next(e);
  } finally {
    client.release();
  }
});

router.put('/products/:id', requireAuth, requireAdmin, async (req, res, next) => {
  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    const existing = await loadProductRow(client, req.params.id);
    if (!existing) {
      await client.query('ROLLBACK');
      return res.status(404).json({ error: 'Producto no encontrado' });
    }

    const name = req.body?.name !== undefined ? String(req.body.name).trim() : existing.name;
    if (!name) {
      await client.query('ROLLBACK');
      return res.status(400).json({ error: 'El nombre del producto es obligatorio' });
    }
    const reservedPut = assertAllowedEntityName(name);
    if (!reservedPut.ok) {
      await client.query('ROLLBACK');
      return res.status(reservedPut.status).json({ error: reservedPut.error });
    }
    const unitBaseId =
      req.body?.unitBaseId !== undefined ? req.body.unitBaseId || null : existing.unit_base_id;
    const familyId =
      req.body?.familyId !== undefined ? req.body.familyId || null : existing.family_id;
    const imgUrl =
      req.body?.imgUrl !== undefined
        ? String(req.body.imgUrl || '').trim() || null
        : existing.img_url;
    const notes =
      req.body?.notes !== undefined
        ? String(req.body.notes || '').trim() || null
        : existing.notes;
    const minStock =
      req.body?.minStock !== undefined ? parseNum(req.body.minStock) : Number(existing.min_stock);
    const targetStock = Number(existing.target_stock) || 0; // unused; do not accept from client
    const isActive =
      req.body?.isActive !== undefined ? Boolean(req.body.isActive) : existing.is_active;
    const parsedDays = parseCompulsoryDays(req.body?.compulsoryDays);
    if (parsedDays === null) {
      await client.query('ROLLBACK');
      return res.status(400).json({ error: COMPULSORY_DAYS_ERROR });
    }
    const compulsoryDays =
      parsedDays === undefined ? (existing.compulsory_days || []).map(Number) : parsedDays;
    const countOrder = parseCountOrder(
      req.body?.countOrder !== undefined ? req.body.countOrder : existing.count_order,
      existing.count_order ?? 0,
    );
    if (countOrder === null) {
      await client.query('ROLLBACK');
      return res.status(400).json({ error: 'El orden de recorrido no es válido' });
    }

    const unitCheck = await checkUnitChange(client, req.params.id, existing.unit_base_id, unitBaseId);
    if (!unitCheck.allowed) {
      await client.query('ROLLBACK');
      return res.status(400).json({ error: unitCheck.error });
    }

    if (!(minStock >= 0)) {
      await client.query('ROLLBACK');
      return res.status(400).json({ error: 'El stock mínimo no puede ser negativo' });
    }
    // maxStock: undefined keeps the stored value, null or "" clears it.
    const parsedMax = parseMaxStock(req.body?.maxStock);
    if (parsedMax === INVALID) {
      await client.query('ROLLBACK');
      return res.status(400).json({ error: MAX_STOCK_ERROR });
    }
    const maxStock =
      parsedMax === undefined ? (existing.max_stock != null ? Number(existing.max_stock) : null) : parsedMax;
    if (maxStock != null && !(maxStock > minStock)) {
      await client.query('ROLLBACK');
      return res.status(400).json({ error: MAX_ABOVE_MIN_ERROR });
    }
    await client.query(
      `UPDATE products
       SET name = $1, unit_base_id = $2, family_id = $3, img_url = $4,
           min_stock = $5, target_stock = $6, notes = $7, is_active = $8,
           compulsory_days = $9, count_order = $10, max_stock = $11,
           edited_at = now(), updated_at = now(), updated_by = $12
       WHERE id = $13`,
      [
        name,
        unitBaseId,
        familyId,
        imgUrl,
        minStock,
        targetStock,
        notes,
        isActive,
        compulsoryDays,
        countOrder,
        maxStock,
        actorUserId(req),
        req.params.id,
      ],
    );

    if (Array.isArray(req.body?.suppliers)) {
      await replaceProductSuppliers(client, req.params.id, req.body.suppliers, actorUserId(req));
    }

    await writeAudit({
      actorUserId: actorUserId(req),
      action: ACTIONS.PRODUCT_UPDATED,
      entityType: 'product',
      entityId: req.params.id,
      metadata: { name, isActive, unitWarn: unitCheck.warn || null },
      req,
    });
    await client.query('COMMIT');

    const row = await loadProductRow(pool, req.params.id);
    const suppliers = await loadProductSuppliers(pool, req.params.id);
    const product = mapProduct(row, { includeAdminFields: true });
    product.suppliers = suppliers.map((s) => mapProductSupplier(s));
    res.json({ product });
  } catch (e) {
    await client.query('ROLLBACK');
    if (e.status) return res.status(e.status).json({ error: e.message });
    if (e.code === '23505') return res.status(409).json({ error: 'Ya existe un producto con ese nombre' });
    if (e.code === '23503') return res.status(400).json({ error: 'Referencia inválida (familia, unidad o proveedor)' });
    next(e);
  } finally {
    client.release();
  }
});

router.patch('/products/:id', requireAuth, requireAdmin, async (req, res, next) => {
  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    const existing = await loadProductRow(client, req.params.id);
    if (!existing) {
      await client.query('ROLLBACK');
      return res.status(404).json({ error: 'Producto no encontrado' });
    }

    const name = req.body?.name !== undefined ? String(req.body.name).trim() : existing.name;
    if (!name) {
      await client.query('ROLLBACK');
      return res.status(400).json({ error: 'El nombre del producto es obligatorio' });
    }
    const reservedPatch = assertAllowedEntityName(name);
    if (!reservedPatch.ok) {
      await client.query('ROLLBACK');
      return res.status(reservedPatch.status).json({ error: reservedPatch.error });
    }
    const unitBaseId =
      req.body?.unitBaseId !== undefined ? req.body.unitBaseId || null : existing.unit_base_id;
    const familyId =
      req.body?.familyId !== undefined ? req.body.familyId || null : existing.family_id;
    const imgUrl =
      req.body?.imgUrl !== undefined
        ? String(req.body.imgUrl || '').trim() || null
        : existing.img_url;
    const notes =
      req.body?.notes !== undefined
        ? String(req.body.notes || '').trim() || null
        : existing.notes;
    const minStock =
      req.body?.minStock !== undefined ? parseNum(req.body.minStock) : Number(existing.min_stock);
    const targetStock = Number(existing.target_stock) || 0; // unused; do not accept from client
    const isActive =
      req.body?.isActive !== undefined ? Boolean(req.body.isActive) : existing.is_active;
    const parsedDays = parseCompulsoryDays(req.body?.compulsoryDays);
    if (parsedDays === null) {
      await client.query('ROLLBACK');
      return res.status(400).json({ error: COMPULSORY_DAYS_ERROR });
    }
    const compulsoryDays =
      parsedDays === undefined ? (existing.compulsory_days || []).map(Number) : parsedDays;
    const countOrder = parseCountOrder(
      req.body?.countOrder !== undefined ? req.body.countOrder : existing.count_order,
      existing.count_order ?? 0,
    );
    if (countOrder === null) {
      await client.query('ROLLBACK');
      return res.status(400).json({ error: 'El orden de recorrido no es válido' });
    }

    const unitCheck = await checkUnitChange(client, req.params.id, existing.unit_base_id, unitBaseId);
    if (!unitCheck.allowed) {
      await client.query('ROLLBACK');
      return res.status(400).json({ error: unitCheck.error });
    }

    if (!(minStock >= 0)) {
      await client.query('ROLLBACK');
      return res.status(400).json({ error: 'El stock mínimo no puede ser negativo' });
    }
    // maxStock: undefined keeps the stored value, null or "" clears it.
    const parsedMax = parseMaxStock(req.body?.maxStock);
    if (parsedMax === INVALID) {
      await client.query('ROLLBACK');
      return res.status(400).json({ error: MAX_STOCK_ERROR });
    }
    const maxStock =
      parsedMax === undefined ? (existing.max_stock != null ? Number(existing.max_stock) : null) : parsedMax;
    if (maxStock != null && !(maxStock > minStock)) {
      await client.query('ROLLBACK');
      return res.status(400).json({ error: MAX_ABOVE_MIN_ERROR });
    }
    await client.query(
      `UPDATE products
       SET name = $1, unit_base_id = $2, family_id = $3, img_url = $4,
           min_stock = $5, target_stock = $6, notes = $7, is_active = $8,
           compulsory_days = $9, count_order = $10, max_stock = $11,
           edited_at = now(), updated_at = now(), updated_by = $12
       WHERE id = $13`,
      [
        name,
        unitBaseId,
        familyId,
        imgUrl,
        minStock,
        targetStock,
        notes,
        isActive,
        compulsoryDays,
        countOrder,
        maxStock,
        actorUserId(req),
        req.params.id,
      ],
    );

    if (Array.isArray(req.body?.suppliers)) {
      await replaceProductSuppliers(client, req.params.id, req.body.suppliers, actorUserId(req));
    }

    await writeAudit({
      actorUserId: actorUserId(req),
      action: ACTIONS.PRODUCT_UPDATED,
      entityType: 'product',
      entityId: req.params.id,
      metadata: { name, isActive, unitWarn: unitCheck.warn || null },
      req,
    });
    await client.query('COMMIT');

    const row = await loadProductRow(pool, req.params.id);
    const suppliers = await loadProductSuppliers(pool, req.params.id);
    const product = mapProduct(row, { includeAdminFields: true });
    product.suppliers = suppliers.map((s) => mapProductSupplier(s));
    res.json({ product });
  } catch (e) {
    await client.query('ROLLBACK');
    if (e.status) return res.status(e.status).json({ error: e.message });
    if (e.code === '23505') return res.status(409).json({ error: 'Ya existe un producto con ese nombre' });
    if (e.code === '23503') return res.status(400).json({ error: 'Referencia inválida (familia, unidad o proveedor)' });
    next(e);
  } finally {
    client.release();
  }
});

router.delete('/products/:id', requireAuth, requireAdmin, async (req, res, next) => {
  try {
    const { rows } = await pool.query(
      `UPDATE products SET is_active = FALSE, edited_at = now(), updated_at = now(), updated_by = $1
       WHERE id = $2 AND is_active = TRUE
       RETURNING id, name`,
      [actorUserId(req), req.params.id],
    );
    if (!rows[0]) return res.status(404).json({ error: 'Producto no encontrado' });
    await writeAudit({
      actorUserId: actorUserId(req),
      action: ACTIONS.PRODUCT_DEACTIVATED,
      entityType: 'product',
      entityId: rows[0].id,
      metadata: { name: rows[0].name },
      req,
    });
    const row = await loadProductRow(pool, rows[0].id);
    res.json({ product: mapProduct(row, { includeAdminFields: true }) });
  } catch (e) {
    next(e);
  }
});

router.get('/products/:id/suppliers', requireAuth, requireAdmin, async (req, res, next) => {
  try {
    const row = await loadProductRow(pool, req.params.id);
    if (!row) return res.status(404).json({ error: 'Producto no encontrado' });
    const suppliers = await loadProductSuppliers(pool, req.params.id);
    res.json({ suppliers: suppliers.map((s) => mapProductSupplier(s)) });
  } catch (e) {
    next(e);
  }
});

router.put('/products/:id/suppliers', requireAuth, requireAdmin, async (req, res, next) => {
  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    const existing = await loadProductRow(client, req.params.id);
    if (!existing) {
      await client.query('ROLLBACK');
      return res.status(404).json({ error: 'Producto no encontrado' });
    }

    // Preferred swap: replaceProductSuppliers deletes all then inserts — one preferred max.
    // When client sends a new preferred, previous is unset automatically in the same TX.
    await replaceProductSuppliers(client, req.params.id, req.body?.suppliers ?? req.body, actorUserId(req));

    await writeAudit({
      actorUserId: actorUserId(req),
      action: ACTIONS.PRODUCT_SUPPLIERS_UPDATED,
      entityType: 'product',
      entityId: req.params.id,
      metadata: { name: existing.name },
      req,
    });
    await client.query('COMMIT');

    const suppliers = await loadProductSuppliers(pool, req.params.id);
    res.json({ suppliers: suppliers.map((s) => mapProductSupplier(s)) });
  } catch (e) {
    await client.query('ROLLBACK');
    if (e.status) return res.status(e.status).json({ error: e.message });
    if (e.code === '23505') {
      return res.status(409).json({ error: 'Conflicto al guardar proveedores (preferido o duplicado)' });
    }
    if (e.code === '23503') return res.status(400).json({ error: 'Referencia inválida (proveedor o unidad)' });
    next(e);
  } finally {
    client.release();
  }
});

export default router;
