import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { pool } from './db.js';

const menu = JSON.parse(
  readFileSync(join(dirname(fileURLToPath(import.meta.url)), 'content/menu-v4.json'), 'utf8'),
);

const PROTO_PRODUCTS = [
  'Harina de Almendra Ecológica',
  'Café en Grano (Tueste Oscuro)',
  'Cajas de Empaque (Medianas)',
];
const PROTO_SUPPLIERS = ['Distribuciones Mediterráneo', 'Finca Los Olivos'];
const PROTO_FAMILIES = ['Secos', 'Líquidos', 'Café', 'Empaque'];
const PROTO_GUIDE = 'pita-ejemplo-borrador';

/** Ingredient name (normalized) → product name, or null when it must stay free text. */
const ALIASES = {
  aove: 'Aceite de oliva virgen extra',
  sesamo: 'Sésamo tostado',
  limon: 'Limón',
  'yogur griego': 'Yogur griego',
  'yogur griego natural': 'Yogur griego',
  'yogur griego natural, sin ajo': 'Yogur griego',
  'espinaca fresca': 'Espinacas frescas',
  'espinacas frescas': 'Espinacas frescas',
  rucula: 'Rúcula',
  'tomate de penjar': 'Tomàquet de penjar',
  'tomate de penjar en dados': 'Tomàquet de penjar',
  ajo: 'Ajo',
  sal: 'Sal',
  patata: 'Patata',
  boniato: 'Boniato',
  'mortadella di bologna i.g.p.': 'Mortadella di Bologna I.G.P.',
  burrata: 'Burrata de leche de búfala',
  'burrata de leche de bufala': 'Burrata de leche de búfala',
  stracciatella: 'Stracciatella',
  'pistacho troceado': 'Pistacho de Bronte D.O.P.',
  'fresa deshidratada': 'Fresa deshidratada',
  avena: 'Avena',
  miel: 'Miel',
  'canela en polvo': 'Canela en polvo',
  zaatar: "Za'atar",
  'pan de masa madre': 'Pan de masa madre',
  'anchoas del cantabrico': 'Anchoas del Cantábrico',
  'boquerones en vinagre': 'Boquerones en vinagre',
  'mejillones en escabeche': 'Mejillones en escabeche',
  'aceituna negra': 'Aceituna negra',
  'aceitunas negras sin hueso': 'Aceituna negra',
  pepino: 'Pepino',
  granada: 'Granada (arilo)',
  'perejil fresco': 'Perejil fresco',
  'perejil fresco picado': 'Perejil fresco',
  'especias suaves': 'Especias suaves (mix pimentón/comino)',
  'almendras, nueces y avellanas': 'Almendras, nueces y avellanas',
  hummus: null,
  falafel: null,
  olivada: null,
  'pan de pita': null,
  'base espinaca': null,
  'base rucula': null,
  zhug: null,
  'harissa solana': null,
  'salsa de yogur con ajo': null,
  escalivada: null,
  'pita chips': null,
  'salsa a elegir': null,
  'salsa tahini': null,
  'cebolla morada encurtida': null,
  'tomate de untar': null,
  'hierbas frescas': null,
  'ralladura de limon': null,
};

function norm(value) {
  return String(value || '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/['’]/g, '')
    .replace(/\s+/g, ' ')
    .trim();
}

async function upsertByName(table, name, insertSql, insertParams, updateSql, updateParams) {
  const existing = await pool.query(
    `SELECT id FROM ${table} WHERE lower(trim(name)) = lower(trim($1))`,
    [name],
  );
  if (existing.rows[0]) {
    if (updateSql) await pool.query(updateSql, [...updateParams, existing.rows[0].id]);
    return existing.rows[0].id;
  }
  const { rows } = await pool.query(insertSql, insertParams);
  return rows[0].id;
}

async function seedCatalogue(actorId) {
  const familyIds = {};
  for (const f of menu.families) {
    const id = await upsertByName(
      'families',
      f.name,
      `INSERT INTO families (name, color_token, sort_order, created_by, updated_by)
       VALUES ($1, $2, $3, $4, $4) RETURNING id`,
      [f.name, f.colorToken, f.sortOrder, actorId],
      `UPDATE families SET name = $1, color_token = $2, sort_order = $3, is_active = TRUE,
         updated_at = now(), updated_by = $4 WHERE id = $5`,
      [f.name, f.colorToken, f.sortOrder, actorId],
    );
    familyIds[f.name] = id;
  }

  const unitIds = {};
  const units = [
    { name: 'Kilogramos', abrev: 'kg', sortOrder: 0 },
    { name: 'Gramos', abrev: 'g', sortOrder: 1 },
    { name: 'Litros', abrev: 'L', sortOrder: 2 },
    { name: 'Unidades', abrev: 'ud', sortOrder: 3 },
    { name: 'Mililitros', abrev: 'ml', sortOrder: 4 },
  ];
  for (const u of units) {
    const id = await upsertByName(
      'units',
      u.name,
      `INSERT INTO units (name, abrev, sort_order, created_by, updated_by)
       VALUES ($1, $2, $3, $4, $4) RETURNING id`,
      [u.name, u.abrev, u.sortOrder, actorId],
      `UPDATE units SET abrev = $1, sort_order = $2, is_active = TRUE,
         updated_at = now(), updated_by = $3 WHERE id = $4`,
      [u.abrev, u.sortOrder, actorId],
    );
    unitIds[u.abrev] = id;
    unitIds[u.name] = id;
  }

  const supplierIds = {};
  for (const s of menu.suppliers) {
    const id = await upsertByName(
      'suppliers',
      s.name,
      `INSERT INTO suppliers (name, order_notes, created_by, updated_by)
       VALUES ($1, $2, $3, $3) RETURNING id`,
      [s.name, s.orderNotes, actorId],
      `UPDATE suppliers SET order_notes = $1, is_active = TRUE, updated_at = now(), updated_by = $2
       WHERE id = $3`,
      [s.orderNotes, actorId],
    );
    supplierIds[s.name] = id;
  }

  const productIds = {};
  for (const p of menu.products) {
    const sourceKey = norm(p.name);
    const touched = await pool.query(
      `SELECT id, edited_at, source_key FROM products
       WHERE source_key = $1
          OR (source_key IS NULL AND lower(trim(name)) = lower(trim($2)))
       ORDER BY (source_key = $1) DESC
       LIMIT 1`,
      [sourceKey, p.name],
    );
    if (touched.rows[0]?.edited_at) {
      if (!touched.rows[0].source_key) {
        await pool.query(`UPDATE products SET source_key = $1 WHERE id = $2 AND source_key IS NULL`, [
          sourceKey,
          touched.rows[0].id,
        ]);
      }
      productIds[sourceKey] = touched.rows[0].id;
      continue;
    }
    const familyId = familyIds[p.family] || null;
    const unitBaseId = unitIds[p.unit] || null;
    const productId = await upsertByName(
      'products',
      p.name,
      `INSERT INTO products (
         name, family_id, unit_base_id, min_stock, target_stock, created_by, updated_by
       ) VALUES ($1, $2, $3, 0, 0, $4, $4) RETURNING id`,
      [p.name, familyId, unitBaseId, actorId],
      `UPDATE products SET name = $1, family_id = $2, unit_base_id = $3, is_active = TRUE,
         updated_at = now(), updated_by = $4 WHERE id = $5`,
      [p.name, familyId, unitBaseId, actorId],
    );
    productIds[norm(p.name)] = productId;
    await pool.query(`UPDATE products SET source_key = $1 WHERE id = $2 AND source_key IS NULL`, [
      norm(p.name),
      productId,
    ]);

    if (!p.supplier) continue;
    const supplierId = supplierIds[p.supplier];
    if (!supplierId) continue;
    await pool.query(
      `DELETE FROM product_suppliers
       WHERE product_id = $1
         AND supplier_id IN (
           SELECT id FROM suppliers WHERE lower(trim(name)) = ANY($2::text[])
         )`,
      [productId, PROTO_SUPPLIERS.map((name) => name.toLowerCase())],
    );
    await pool.query(
      `UPDATE product_suppliers SET is_preferred = FALSE, updated_at = now(), updated_by = $2
       WHERE product_id = $1 AND supplier_id <> $3 AND is_preferred = TRUE`,
      [productId, actorId, supplierId],
    );
    const link = await pool.query(
      `SELECT id FROM product_suppliers WHERE product_id = $1 AND supplier_id = $2`,
      [productId, supplierId],
    );
    if (link.rows[0]) {
      await pool.query(
        `UPDATE product_suppliers SET
           purchase_format = $1, purchase_unit_id = $2, conversion_to_base = $3,
           price = $4, purchase_multiple = 1, is_preferred = TRUE,
           updated_at = now(), updated_by = $5
         WHERE id = $6`,
        [p.purchaseFormat, unitBaseId, p.packQty, p.price, actorId, link.rows[0].id],
      );
      continue;
    }
    await pool.query(
      `INSERT INTO product_suppliers (
         product_id, supplier_id, purchase_format, purchase_unit_id,
         conversion_to_base, price, purchase_multiple, is_preferred, created_by, updated_by
       ) VALUES ($1,$2,$3,$4,$5,$6,1,TRUE,$7,$7)`,
      [
        productId,
        supplierId,
        p.purchaseFormat,
        unitBaseId,
        p.packQty,
        p.price,
        actorId,
      ],
    );
  }

  await pool.query(
    `UPDATE products SET is_active = FALSE, updated_at = now(), updated_by = $2
     WHERE lower(trim(name)) = ANY($1::text[])`,
    [PROTO_PRODUCTS.map((n) => n.toLowerCase()), actorId],
  );
  // Escopinyes removed from menu-v4; keep row soft-inactive so seed never reactivates it.
  await pool.query(
    `UPDATE products SET is_active = FALSE, updated_at = now(), updated_by = $1
     WHERE lower(trim(name)) = lower('Escopinyes al natural')`,
    [actorId],
  );
  await pool.query(
    `UPDATE suppliers SET is_active = FALSE, updated_at = now(), updated_by = $2
     WHERE lower(trim(name)) = ANY($1::text[])`,
    [PROTO_SUPPLIERS.map((n) => n.toLowerCase()), actorId],
  );
  await pool.query(
    `UPDATE families SET is_active = FALSE, updated_at = now(), updated_by = $2
     WHERE lower(trim(name)) = ANY($1::text[])
       AND NOT EXISTS (
         SELECT 1 FROM products p WHERE p.family_id = families.id AND p.is_active = TRUE
       )`,
    [PROTO_FAMILIES.map((n) => n.toLowerCase()), actorId],
  );

  console.log('Catálogo v4:', menu.products.length, 'productos');
  return { productIds, unitIds };
}

function productForIngredient(name, productIds) {
  const key = norm(name);
  if (Object.prototype.hasOwnProperty.call(ALIASES, key)) {
    const target = ALIASES[key];
    return target ? productIds[norm(target)] || null : null;
  }
  return productIds[key] || null;
}

const CATEGORY_ORDER = ['Pitas', 'Lleugers', 'Snacks', 'Dolc', 'Bases', 'Elaboración'];

function asBatch(guide) {
  if (guide.yieldUnit === 'g' && guide.yieldQty) {
    const grams = Number(guide.yieldQty);
    const pretty = Number.isInteger(grams) ? String(grams) : String(grams).replace('.', ',');
    const prefix = `Rinde ${pretty} g por lote.`;
    const summary = String(guide.summary || '').startsWith('Rinde ')
      ? guide.summary
      : `${prefix} ${guide.summary || ''}`.trim();
    return { yieldQty: 1, yieldUnit: 'ud', summary };
  }
  return { yieldQty: guide.yieldQty, yieldUnit: guide.yieldUnit, summary: guide.summary };
}

async function seedGuides(actorId, productIds, unitIds) {
  const catIds = {};
  const categories = [...new Set(menu.guides.map((g) => g.category))].sort((a, b) => {
    const ia = CATEGORY_ORDER.indexOf(a);
    const ib = CATEGORY_ORDER.indexOf(b);
    return (ia < 0 ? 99 : ia) - (ib < 0 ? 99 : ib);
  });
  for (let i = 0; i < categories.length; i++) {
    const name = categories[i];
    const id = await upsertByName(
      'guide_categories',
      name,
      `INSERT INTO guide_categories (name, sort_order, created_by, updated_by)
       VALUES ($1, $2, $3, $3) RETURNING id`,
      [name, i + 1, actorId],
      `UPDATE guide_categories SET sort_order = $1, is_active = TRUE, updated_at = now(), updated_by = $2
       WHERE id = $3`,
      [i + 1, actorId],
    );
    catIds[name] = id;
  }

  for (const guide of menu.guides) {
    const batch = asBatch(guide);
    const yieldUnitId = batch.yieldUnit ? unitIds[batch.yieldUnit] || null : null;
    const existing = await pool.query(
      `SELECT id, edited_at FROM guides WHERE slug = $1`,
      [guide.slug],
    );
    if (existing.rows[0]?.edited_at) continue;
    let guideId = existing.rows[0]?.id;
    if (guideId) {
      await pool.query(
        `UPDATE guides SET
           type = 'receta', title = $1, category_id = $2, summary = $3,
           yield_qty = $4, yield_unit_id = $5, is_published = FALSE, is_active = TRUE,
           updated_at = now(), updated_by = $6
         WHERE id = $7 AND edited_at IS NULL`,
        [guide.title, catIds[guide.category], batch.summary, batch.yieldQty, yieldUnitId, actorId, guideId],
      );
      await pool.query(`DELETE FROM guide_ingredients WHERE guide_id = $1`, [guideId]);
      await pool.query(`DELETE FROM guide_steps WHERE guide_id = $1`, [guideId]);
    } else {
      const { rows } = await pool.query(
        `INSERT INTO guides (
           type, title, slug, category_id, summary, yield_qty, yield_unit_id,
           is_published, version, created_by, updated_by
         ) VALUES ('receta', $1, $2, $3, $4, $5, $6, FALSE, 1, $7, $7)
         RETURNING id`,
        [guide.title, guide.slug, catIds[guide.category], batch.summary, batch.yieldQty, yieldUnitId, actorId],
      );
      guideId = rows[0].id;
    }

    for (let i = 0; i < guide.ingredients.length; i++) {
      const ing = guide.ingredients[i];
      const productId = productForIngredient(ing.name, productIds);
      const unitId = unitIds[ing.unit] || null;
      if (productId) {
        await pool.query(
          `INSERT INTO guide_ingredients (
             guide_id, product_id, quantity, unit_id, notes, sort_order, created_by, updated_by
           ) VALUES ($1, $2, $3, $4, $5, $6, $7, $7)`,
          [guideId, productId, ing.qty, unitId, ing.notes, i, actorId],
        );
      } else {
        await pool.query(
          `INSERT INTO guide_ingredients (
             guide_id, free_text_name, quantity, unit_id, notes, sort_order, created_by, updated_by
           ) VALUES ($1, $2, $3, $4, $5, $6, $7, $7)`,
          [guideId, ing.name, ing.qty, unitId, ing.notes, i, actorId],
        );
      }
    }

    for (let i = 0; i < guide.steps.length; i++) {
      await pool.query(
        `INSERT INTO guide_steps (guide_id, step_number, instruction, created_by, updated_by)
         VALUES ($1, $2, $3, $4, $4)`,
        [guideId, i + 1, guide.steps[i], actorId],
      );
    }
  }

  await pool.query(
    `UPDATE guides SET is_active = FALSE, is_published = FALSE, updated_at = now(), updated_by = $2
     WHERE slug = $1`,
    [PROTO_GUIDE, actorId],
  );
  // Keep Picoteo rows but never re-activate on seed (removed from menu-v4.json).
  await pool.query(
    `UPDATE guides SET is_active = FALSE, is_published = FALSE, updated_at = now(), updated_by = $1
     WHERE slug = 'picoteo-solana-2-personas'`,
    [actorId],
  );
  console.log('Recetas v4:', menu.guides.length);
}

export async function seedMenuContent(actorId) {
  const { productIds, unitIds } = await seedCatalogue(actorId);
  await seedGuides(actorId, productIds, unitIds);
}
