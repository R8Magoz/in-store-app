import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { pool } from './db.js';

const menu = JSON.parse(
  readFileSync(join(dirname(fileURLToPath(import.meta.url)), 'content/menu-v4.json'), 'utf8'),
);

/** Ingredient name (normalized) → product name, or null when it must stay free text. */
const ALIASES = {
  aove: 'Aceite de oliva virgen extra',
  sesamo: 'Sésamo tostado',
  limon: 'Limón',
  'yogur griego': 'Yogur griego',
  'yogur griego natural': 'Yogur griego',
  'yogur griego natural, sin ajo': 'Yogur griego',
  'espinaca fresca': 'Espinacas',
  'espinacas frescas': 'Espinacas',
  rucula: 'Rúcula',
  'tomate de penjar': 'Tomàquet de penjar',
  'tomate de penjar en dados': 'Tomàquet de penjar',
  ajo: 'Ajo',
  sal: 'Sal',
  patata: 'Patata',
  boniato: 'Boniato',
  'mortadella di bologna i.g.p.': 'Mortadella di Bologna IGP',
  burrata: 'Burrata de búfala',
  'burrata de leche de bufala': 'Burrata de búfala',
  stracciatella: 'Stracciatella',
  'pistacho troceado': 'Pistacho de Bronte',
  'fresa deshidratada': 'Fresa deshidratada',
  avena: 'Avena',
  miel: 'Miel',
  'canela en polvo': 'Canela',
  zaatar: "Za'atar",
  'pan de masa madre': 'Pan de masa madre',
  // Lista aprobada 2026-12: no longer products (free text in recipes).
  'anchoas del cantabrico': null,
  'boquerones en vinagre': null,
  'mejillones en escabeche': null,
  'aceituna negra': 'Aceituna negra',
  'aceitunas negras sin hueso': 'Aceituna negra',
  pepino: 'Pepino',
  granada: 'Granada (arilo)',
  'perejil fresco': 'Perejil',
  'perejil fresco picado': 'Perejil',
  'especias suaves': 'Especias suaves (boniato)',
  'almendras, nueces y avellanas': 'Frutos secos (almendra, nuez, avellana)',
  // Renamed in the approved list 2026-12: old ingredient names keep their product.
  'bicarbonato sodico': 'Bicarbonato',
  'cilantro fresco': 'Cilantro',
  'guindilla verde fresca': 'Guindilla verde',
  'tahini (pasta pura)': 'Tahini',
  hummus: null,
  falafel: 'Falafel',
  olivada: null,
  'pan de pita': null,
  'base espinaca': null,
  'base rucula': null,
  zhug: null,
  'harissa solana': 'Harissa Solana',
  'salsa de yogur con ajo': null,
  escalivada: 'Escalivada',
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

/**
 * Insert-only lookup: return existing id by name, or insert and return new id.
 * Never updates name, is_active, notes, or any other column of an existing row.
 */
async function insertIfMissingByName(table, name, insertSql, insertParams) {
  const existing = await pool.query(
    `SELECT id FROM ${table} WHERE lower(trim(name)) = lower(trim($1))`,
    [name],
  );
  if (existing.rows[0]) return existing.rows[0].id;
  const { rows } = await pool.query(insertSql, insertParams);
  return rows[0].id;
}

/**
 * Insert-only catalogue seed. `data` defaults to menu-v4.json (tests pass an older snapshot).
 */
export async function seedCatalogue(actorId, data = menu) {
  const familyIds = {};
  for (const f of data.families) {
    const id = await insertIfMissingByName(
      'families',
      f.name,
      `INSERT INTO families (name, color_token, sort_order, created_by, updated_by)
       VALUES ($1, $2, $3, $4, $4) RETURNING id`,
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
    { name: 'Botellas', abrev: 'botella', sortOrder: 5 },
  ];
  for (const u of units) {
    const id = await insertIfMissingByName(
      'units',
      u.name,
      // Same default as migration 027: kg and L step by 0,5 on Conteo, the rest by 1.
      `INSERT INTO units (name, abrev, sort_order, count_step, created_by, updated_by)
       VALUES ($1, $2, $3, $4, $5, $5) RETURNING id`,
      [u.name, u.abrev, u.sortOrder, ['kg', 'l'].includes(u.abrev.toLowerCase()) ? 0.5 : 1, actorId],
    );
    unitIds[u.abrev] = id;
    unitIds[u.name] = id;
  }

  const supplierIds = {};
  for (const s of data.suppliers) {
    const id = await insertIfMissingByName(
      'suppliers',
      s.name,
      `INSERT INTO suppliers (name, order_notes, created_by, updated_by)
       VALUES ($1, $2, $3, $3) RETURNING id`,
      [s.name, s.orderNotes, actorId],
    );
    supplierIds[s.name] = id;
  }

  const productIds = {};
  let insertedProducts = 0;
  let skippedProducts = 0;
  for (const p of data.products) {
    const sourceKey = norm(p.name);
    const existing = await pool.query(
      `SELECT id, source_key FROM products
       WHERE source_key = $1
          OR (source_key IS NULL AND lower(trim(name)) = lower(trim($2)))
       ORDER BY (source_key = $1) DESC NULLS LAST
       LIMIT 1`,
      [sourceKey, p.name],
    );
    if (existing.rows[0]) {
      // Existing row: never touch name, family, unit, minimum, is_active, suppliers or notes.
      productIds[sourceKey] = existing.rows[0].id;
      skippedProducts += 1;
      continue;
    }

    const familyId = familyIds[p.family] || null;
    const unitBaseId = unitIds[p.unit] || null;
    const { rows } = await pool.query(
      `INSERT INTO products (
         name, family_id, unit_base_id, min_stock, target_stock, source_key, compulsory_days,
         created_by, updated_by
       ) VALUES ($1, $2, $3, 0, 0, $4, $5, $6, $6) RETURNING id`,
      [p.name, familyId, unitBaseId, sourceKey, p.compulsoryDays || [1, 2, 3, 4, 5, 6, 7], actorId],
    );
    const productId = rows[0].id;
    productIds[sourceKey] = productId;
    insertedProducts += 1;

    if (!p.supplier) continue;
    const supplierId = supplierIds[p.supplier];
    if (!supplierId) continue;
    await pool.query(
      `INSERT INTO product_suppliers (
         product_id, supplier_id, purchase_format, purchase_unit_id,
         conversion_to_base, purchase_multiple, is_preferred, created_by, updated_by
       ) VALUES ($1,$2,$3,$4,$5,1,TRUE,$6,$6)`,
      [productId, supplierId, p.purchaseFormat, unitBaseId, p.packQty, actorId],
    );
  }

  console.log(
    `Catálogo v4: ${data.products.length} en menú (${insertedProducts} insertados, ${skippedProducts} ya existían)`,
  );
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
    const id = await insertIfMissingByName(
      'guide_categories',
      name,
      `INSERT INTO guide_categories (name, sort_order, created_by, updated_by)
       VALUES ($1, $2, $3, $3) RETURNING id`,
      [name, i + 1, actorId],
    );
    catIds[name] = id;
  }

  let insertedGuides = 0;
  let skippedGuides = 0;
  for (const guide of menu.guides) {
    const existing = await pool.query(`SELECT id FROM guides WHERE slug = $1`, [guide.slug]);
    if (existing.rows[0]) {
      // Existing recipe: never overwrite title, ingredients, steps, or is_active.
      skippedGuides += 1;
      continue;
    }

    const batch = asBatch(guide);
    const yieldUnitId = batch.yieldUnit ? unitIds[batch.yieldUnit] || null : null;
    const { rows } = await pool.query(
      `INSERT INTO guides (
         type, title, slug, category_id, summary, yield_qty, yield_unit_id,
         is_published, version, created_by, updated_by
       ) VALUES ('receta', $1, $2, $3, $4, $5, $6, FALSE, 1, $7, $7)
       RETURNING id`,
      [guide.title, guide.slug, catIds[guide.category], batch.summary, batch.yieldQty, yieldUnitId, actorId],
    );
    const guideId = rows[0].id;
    insertedGuides += 1;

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

  console.log(
    `Recetas v4: ${menu.guides.length} en menú (${insertedGuides} insertadas, ${skippedGuides} ya existían)`,
  );
}

/**
 * Insert-only catalogue + guides seed.
 * Never updates name, family, unit, minimum, is_active, supplier links or notes of existing rows.
 */
export async function seedMenuContent(actorId) {
  const { productIds, unitIds } = await seedCatalogue(actorId);
  await seedGuides(actorId, productIds, unitIds);
}
