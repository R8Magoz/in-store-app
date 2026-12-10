#!/usr/bin/env node
/**
 * Approved product list, December 2026 (queue item 4). Data migration, never via the seed.
 *
 * Dry-run by default: reads the database, prints every change and writes nothing.
 * `--apply` runs the same plan in one transaction. Marc runs `--apply` himself.
 *
 *   node scripts/apply-catalogue-2026-12.mjs            # dry-run
 *   node scripts/apply-catalogue-2026-12.mjs --apply    # write
 *
 * Uses DATABASE_URL from env or backend/.env. Prints the database host (never credentials).
 *
 * Rules:
 * - Match products by source_key (normalised name, as the seed sets it); fall back to the
 *   exact name only when source_key is NULL, and report it.
 * - Never hard-delete: removed products (and the Conservas family) are set inactive.
 * - Renames keep the same row (id, movements, count lines, recipes); source_key follows the
 *   new name so a later `seed --force-insert-missing` does not insert a duplicate.
 * - Compulsory days (ISO 1 = lunes ... 7 = domingo): every day for the list below, lunes for
 *   every other active product.
 * - No prices: every supplier-link price is set to NULL ("Precios borrados: N"); new links get
 *   none. Needs migration 026 (price nullable), which Render runs on deploy.
 * - Idempotent: running it again after --apply reports "ya aplicado" and changes nothing.
 */
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const ALL_DAYS = [1, 2, 3, 4, 5, 6, 7];
const LUNES = [1];

export const EXPECTED_ACTIVE = 72;
export const EXPECTED_ALL_DAYS = 28;

const DEACTIVATE = [
  'Anchoas del Cantábrico',
  'Boquerones en vinagre',
  'Mejillones en escabeche',
  'Sidra Solana',
  "Vermut Negre d'Aixeta",
  "Vermut Blanc d'Aixeta",
  'Espresso',
  'Cortado',
  'Café con leche',
  'Americano',
  'Descafeinado',
  'Té in house: Moroccan Mint',
  'Té in house: Hibisco & cítrico/especias',
  'Pechuga de pollo',
  'Ternera (corte magro)',
  'Berenjena',
  'Pimiento rojo',
  'Cebolla (blanca)',
  'Guindilla roja seca / ñora',
  'Especias shawarma (mix)',
  'Pimentón ahumado',
  'Chocolate negro 70%',
  'Tomate (para asar / semi-secar)',
  'Harina floja',
  'Huevos',
  'Azúcar moreno',
  'Mantequilla A.O.P.',
  'Levadura fresca',
];

/** [current name, new name, options] */
const RENAMES = [
  ['Packaging — pita / bocadillo', 'Envase pita'],
  ['Packaging — bowl / snack', 'Envase bowl y snack'],
  ['Packaging — bollería / postre', 'Envase bollería y postre'],
  ['Croissant (unidad)', 'Croissant'],
  ['Pain au chocolat (unidad)', 'Pain au chocolat'],
  ['Tahini (pasta pura)', 'Tahini'],
  ['fritz-kola sin azúcar / superzero', 'fritz-kola superzero'],
  ['Vichy Catalán con gas', 'Vichy Catalán'],
  ['Cervesa', 'Cerveza'],
  ['Espinacas frescas', 'Espinacas'],
  ['Perejil fresco', 'Perejil'],
  ['Cilantro fresco', 'Cilantro'],
  ['Menta fresca', 'Menta'],
  ['Guindilla verde fresca', 'Guindilla verde'],
  ['Canela en polvo', 'Canela'],
  ['Bicarbonato sódico', 'Bicarbonato'],
  ['Especias suaves (mix pimentón/comino)', 'Especias suaves (boniato)'],
  ['Almendras, nueces y avellanas', 'Frutos secos (almendra, nuez, avellana)'],
  ['Burrata de leche de búfala', 'Burrata de búfala'],
  ['Mortadella di Bologna I.G.P.', 'Mortadella di Bologna IGP'],
  ['Pistacho de Bronte D.O.P.', 'Pistacho de Bronte'],
];

const NEW_UNITS = [
  { name: 'Botellas', abrev: 'botella' },
];

const NEW_SUPPLIERS = [
  { name: 'Oxfam Intermón', orderNotes: 'Café de comercio justo.' },
  { name: 'Nomad Coffee', orderNotes: 'Café de especialidad.' },
];

const NEW_FAMILIES = [
  { name: 'Café', colorToken: 'teja', sortOrder: 9 },
  { name: 'Elaboraciones compradas', colorToken: 'sol', sortOrder: 10 },
];
const FAMILY_RENAMES = [
  ['Aceites y vinagre', 'Aceitunas, aceites y vinagre'],
  ['Empaque', 'Envases'],
];
const FAMILY_DEACTIVATE = ['Conservas'];
const PRODUCT_MOVES = [
  ['Aceituna verde', 'Aceitunas, aceites y vinagre'],
  ['Aceituna negra', 'Aceitunas, aceites y vinagre'],
];

/** New products. "Envases" is the existing family "Empaque", renamed above. */
const CREATE = [
  { name: 'Café Tierra Madre', family: 'Café', unit: 'kg', supplier: 'Oxfam Intermón' },
  { name: 'Café Entre Ríos', family: 'Café', unit: 'kg', supplier: 'Nomad Coffee' },
  { name: 'Café descafeinado', family: 'Café', unit: 'kg', supplier: 'Oxfam Intermón' },
  { name: 'Leche entera', family: 'Café', unit: 'L' },
  { name: 'Bebida de avena', family: 'Café', unit: 'L' },
  { name: 'Bebida de soja', family: 'Café', unit: 'L' },
  { name: 'Vermut', family: 'Bebidas', unit: 'botella' },
  { name: 'Té verde', family: 'Bebidas', unit: 'kg' },
  { name: 'Hibisco seco', family: 'Bebidas', unit: 'kg' },
  { name: 'Falafel', family: 'Elaboraciones compradas', unit: 'ud' },
  { name: 'Pollo marinado shawarma', family: 'Elaboraciones compradas', unit: 'kg' },
  { name: 'Ternera marinada en harissa', family: 'Elaboraciones compradas', unit: 'kg' },
  { name: 'Escalivada', family: 'Elaboraciones compradas', unit: 'kg' },
  { name: 'Harissa Solana', family: 'Elaboraciones compradas', unit: 'kg' },
  { name: 'Tomate semiseco', family: 'Elaboraciones compradas', unit: 'kg' },
  { name: 'Cuadrado de chocolate y tahini', family: 'Elaboraciones compradas', unit: 'ud' },
  { name: 'Tomate', family: 'Frescos', unit: 'kg', supplier: 'Asentador Mercabarna' },
  { name: 'Dátiles', family: 'Despensa seca', unit: 'kg' },
  { name: 'Vaso de café para llevar con tapa', family: 'Envases', unit: 'ud' },
];

/** Compulsory every day (final names). Every other active product: lunes only. */
const EVERY_DAY = [
  'Leche entera',
  'Bebida de avena',
  'Bebida de soja',
  'Falafel',
  'Pollo marinado shawarma',
  'Ternera marinada en harissa',
  'Escalivada',
  'Cuadrado de chocolate y tahini',
  'Mortadella di Bologna IGP',
  'Burrata de búfala',
  'Stracciatella',
  'Yogur griego',
  'Espinacas',
  'Rúcula',
  'Pepino',
  'Tomate',
  'Tomàquet de penjar',
  'Cebolla morada',
  'Limón',
  'Granada (arilo)',
  'Perejil',
  'Cilantro',
  'Menta',
  'Patata',
  'Boniato',
  'Croissant',
  'Pain au chocolat',
  'Pan de masa madre',
];

/** Same normalisation as backend/src/seedMenu.js (source_key). */
export function norm(value) {
  return String(value || '')
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .toLowerCase()
    .replace(/['’]/g, '')
    .replace(/\s+/g, ' ')
    .trim();
}

const lower = (s) => String(s || '').trim().toLowerCase();
const sameDays = (a, b) =>
  JSON.stringify([...(a || [])].map(Number).sort((x, y) => x - y)) ===
  JSON.stringify([...(b || [])].map(Number).sort((x, y) => x - y));
const DAY_NAMES = ['lunes', 'martes', 'miércoles', 'jueves', 'viernes', 'sábado', 'domingo'];
function daysText(days) {
  const d = [...new Set((days || []).map(Number))].sort((a, b) => a - b);
  if (d.length === 0) return 'siempre opcional';
  if (d.length === 7) return 'a diario';
  const names = d.map((x) => DAY_NAMES[x - 1]);
  return names.length === 1 ? names[0] : `${names.slice(0, -1).join(', ')} y ${names[names.length - 1]}`;
}

/**
 * Build the plan (read-only) and, when `apply` is true, execute it in one transaction.
 * @param {import('pg').Pool | import('pg').PoolClient} db
 * @param {{ apply?: boolean, dbLabel?: string, log?: (line: string) => void }} [opts]
 */
export async function runCatalogue2026(db, { apply = false, dbLabel = '(desconocida)', log = console.log } = {}) {
  const client = typeof db.connect === 'function' && !db.release ? await db.connect() : db;
  const ownsClient = client !== db;
  const changes = []; // { kind, name, detail }
  const notes = []; // warnings and name fallbacks
  const actions = []; // ordered async (client) => void, run only with --apply

  try {
    const { rows: products } = await client.query(
      `SELECT p.id, p.name, p.source_key, p.is_active, p.family_id, p.unit_base_id,
              p.compulsory_days,
              EXISTS (SELECT 1 FROM stock_movements m WHERE m.product_id = p.id) AS has_movements
       FROM products p`,
    );
    const { rows: families } = await client.query(`SELECT id, name, is_active FROM families`);
    const { rows: units } = await client.query(`SELECT id, name, abrev FROM units`);
    const { rows: suppliers } = await client.query(`SELECT id, name FROM suppliers`);
    const { rows: priceRows } = await client.query(
      `SELECT COUNT(*)::int AS n FROM product_suppliers WHERE price IS NOT NULL`,
    );
    const pricesToClear = priceRows[0].n;
    const { rows: priceCol } = await client.query(
      `SELECT is_nullable FROM information_schema.columns
       WHERE table_name = 'product_suppliers' AND column_name = 'price'`,
    );
    const priceNullable = priceCol[0]?.is_nullable === 'YES';

    const familyByName = new Map(families.map((f) => [lower(f.name), f]));
    const unitByAbrev = new Map(units.map((u) => [lower(u.abrev), u]));
    const supplierByName = new Map(suppliers.map((s) => [lower(s.name), s]));

    /** Find a product by source_key; fall back to exact name only when source_key is NULL. */
    function findProduct(name) {
      const key = norm(name);
      const byKey = products.find((p) => p.source_key === key);
      if (byKey) return byKey;
      const byName = products.find((p) => p.source_key == null && lower(p.name) === lower(name));
      if (byName) {
        notes.push(`Coincidencia por nombre (source_key vacío): ${byName.name}`);
        return byName;
      }
      return null;
    }

    // Placeholder ids for rows created during --apply (resolved when actions run).
    const created = { units: new Map(), suppliers: new Map(), families: new Map() };
    const unitId = (abrev) => unitByAbrev.get(lower(abrev))?.id || created.units.get(lower(abrev));
    const supplierId = (name) => supplierByName.get(lower(name))?.id || created.suppliers.get(lower(name));
    const familyId = (name) => familyByName.get(lower(name))?.id || created.families.get(lower(name));

    // ── Units ───────────────────────────────────────────────────────────────
    for (const u of NEW_UNITS) {
      if (unitByAbrev.has(lower(u.abrev))) continue;
      changes.push({ kind: 'Unidad nueva', name: u.name, detail: `abreviatura ${u.abrev}` });
      actions.push(async (c) => {
        const { rows } = await c.query(
          `INSERT INTO units (name, abrev, sort_order) VALUES ($1, $2, 10) RETURNING id`,
          [u.name, u.abrev],
        );
        created.units.set(lower(u.abrev), rows[0].id);
      });
    }

    // ── Suppliers ───────────────────────────────────────────────────────────
    for (const s of NEW_SUPPLIERS) {
      if (supplierByName.has(lower(s.name))) continue;
      changes.push({ kind: 'Proveedor nuevo', name: s.name, detail: '' });
      actions.push(async (c) => {
        const { rows } = await c.query(
          `INSERT INTO suppliers (name, order_notes) VALUES ($1, $2) RETURNING id`,
          [s.name, s.orderNotes],
        );
        created.suppliers.set(lower(s.name), rows[0].id);
      });
    }

    // ── Families ────────────────────────────────────────────────────────────
    for (const f of NEW_FAMILIES) {
      if (familyByName.has(lower(f.name))) continue;
      changes.push({ kind: 'Familia nueva', name: f.name, detail: '' });
      actions.push(async (c) => {
        const { rows } = await c.query(
          `INSERT INTO families (name, color_token, sort_order) VALUES ($1, $2, $3) RETURNING id`,
          [f.name, f.colorToken, f.sortOrder],
        );
        created.families.set(lower(f.name), rows[0].id);
      });
    }
    for (const [from, to] of FAMILY_RENAMES) {
      const fam = familyByName.get(lower(from));
      if (!fam) {
        if (!familyByName.has(lower(to))) notes.push(`Familia no encontrada: ${from}`);
        continue;
      }
      changes.push({ kind: 'Familia renombrada', name: from, detail: `pasa a "${to}"` });
      familyByName.delete(lower(from));
      familyByName.set(lower(to), { ...fam, name: to });
      actions.push((c) =>
        c.query(`UPDATE families SET name = $1, updated_at = now() WHERE id = $2`, [to, fam.id]),
      );
    }

    // ── Products: renames (same row) ────────────────────────────────────────
    for (const [from, to, opts = {}] of RENAMES) {
      let p = findProduct(from);
      if (!p) {
        if (findProduct(to)) {
          p = findProduct(to);
        } else {
          notes.push(`Producto no encontrado para renombrar: ${from}`);
          continue;
        }
      }
      if (p.name !== to) {
        const clash = products.find((x) => x.id !== p.id && lower(x.name) === lower(to));
        if (clash) {
          notes.push(`No se puede renombrar "${from}": ya existe "${to}"`);
          continue;
        }
        changes.push({ kind: 'Renombrado', name: p.name, detail: `pasa a "${to}"` });
        const id = p.id;
        actions.push((c) =>
          c.query(
            `UPDATE products SET name = $1, source_key = $2, edited_at = now(), updated_at = now() WHERE id = $3`,
            [to, norm(to), id],
          ),
        );
        p.name = to;
        p.source_key = norm(to);
      }
      if (opts.unit) {
        const target = unitByAbrev.get(lower(opts.unit));
        if (!target || target.id !== p.unit_base_id) {
          changes.push({
            kind: 'Unidad cambiada',
            name: to,
            detail: `unidad de conteo: ${opts.unit}${p.has_movements ? ' (tiene movimientos: las cantidades anteriores quedan en la unidad antigua)' : ''}`,
          });
          if (p.has_movements) notes.push(`${to}: cambia la unidad a ${opts.unit} con movimientos previos`);
          const id = p.id;
          actions.push((c) =>
            c.query(`UPDATE products SET unit_base_id = $1, updated_at = now() WHERE id = $2`, [
              unitId(opts.unit),
              id,
            ]),
          );
        }
      }
    }

    // ── Products: family moves ──────────────────────────────────────────────
    for (const [name, famName] of PRODUCT_MOVES) {
      const p = findProduct(name);
      if (!p) {
        notes.push(`Producto no encontrado para mover: ${name}`);
        continue;
      }
      const target = familyByName.get(lower(famName));
      if (target && target.id === p.family_id) continue;
      changes.push({ kind: 'Cambio de familia', name: p.name, detail: `a "${famName}"` });
      const id = p.id;
      actions.push((c) =>
        c.query(`UPDATE products SET family_id = $1, updated_at = now() WHERE id = $2`, [familyId(famName), id]),
      );
    }

    // ── Products: deactivate (never delete) ─────────────────────────────────
    const deactivatedIds = new Set();
    for (const name of DEACTIVATE) {
      const p = findProduct(name);
      if (!p) {
        notes.push(`Producto no encontrado para desactivar: ${name}`);
        continue;
      }
      if (!p.is_active) continue;
      deactivatedIds.add(p.id);
      changes.push({ kind: 'Desactivado', name: p.name, detail: 'queda inactivo, conserva su historial' });
      const id = p.id;
      actions.push((c) =>
        c.query(`UPDATE products SET is_active = FALSE, updated_at = now() WHERE id = $1`, [id]),
      );
    }

    // ── Products: create ────────────────────────────────────────────────────
    const createdNames = [];
    for (const n of CREATE) {
      const existing = findProduct(n.name);
      if (existing) {
        if (!existing.is_active) notes.push(`Ya existe inactivo (no se reactiva): ${n.name}`);
        continue;
      }
      const days = EVERY_DAY.includes(n.name) ? ALL_DAYS : LUNES;
      createdNames.push(n.name);
      changes.push({
        kind: 'Creado',
        name: n.name,
        detail: `${n.family} · ${n.unit}${n.supplier ? ` · ${n.supplier}` : ''} · obligatorio ${daysText(days)}`,
      });
      actions.push(async (c) => {
        const { rows } = await c.query(
          `INSERT INTO products (name, source_key, family_id, unit_base_id, min_stock, target_stock, compulsory_days)
           VALUES ($1, $2, $3, $4, 0, 0, $5) RETURNING id`,
          [n.name, norm(n.name), familyId(n.family), unitId(n.unit), days],
        );
        if (n.supplier) {
          // No price (the app does not use prices).
          await c.query(
            `INSERT INTO product_suppliers (product_id, supplier_id, purchase_unit_id, conversion_to_base, purchase_multiple, is_preferred)
             VALUES ($1, $2, $3, 1, 1, TRUE)`,
            [rows[0].id, supplierId(n.supplier), unitId(n.unit)],
          );
        }
      });
    }

    // ── Prices: none in the app ─────────────────────────────────────────────
    if (pricesToClear > 0) {
      changes.push({
        kind: 'Precios borrados',
        name: '(vínculos con proveedor)',
        detail: `${pricesToClear} precios pasan a vacío`,
      });
      actions.push((c) =>
        c.query(`UPDATE product_suppliers SET price = NULL, updated_at = now() WHERE price IS NOT NULL`),
      );
    }
    if (!priceNullable) {
      notes.push('Falta la migración 026 (precio opcional): despliega la app antes de aplicar.');
    }

    // ── Families: deactivate ────────────────────────────────────────────────
    for (const name of FAMILY_DEACTIVATE) {
      const fam = familyByName.get(lower(name));
      if (!fam || !fam.is_active) continue;
      changes.push({ kind: 'Familia desactivada', name, detail: 'tras mover sus productos' });
      actions.push((c) =>
        c.query(`UPDATE families SET is_active = FALSE, updated_at = now() WHERE id = $1`, [fam.id]),
      );
    }

    // ── Compulsory days for every product that stays active ─────────────────
    const finalActive = products.filter((p) => p.is_active && !deactivatedIds.has(p.id));
    for (const p of finalActive) {
      const days = EVERY_DAY.includes(p.name) ? ALL_DAYS : LUNES;
      if (sameDays(p.compulsory_days, days)) continue;
      changes.push({
        kind: 'Días obligatorios',
        name: p.name,
        detail: `${daysText(p.compulsory_days)} pasa a ${daysText(days)}`,
      });
      const id = p.id;
      actions.push((c) =>
        c.query(`UPDATE products SET compulsory_days = $1, updated_at = now() WHERE id = $2`, [days, id]),
      );
    }
    for (const name of EVERY_DAY) {
      if (!finalActive.some((p) => p.name === name) && !createdNames.includes(name)) {
        notes.push(`Producto "a diario" no encontrado entre los activos: ${name}`);
      }
    }

    const activeAfter = finalActive.length + createdNames.length;
    const allDaysAfter =
      finalActive.filter((p) => EVERY_DAY.includes(p.name)).length +
      createdNames.filter((n) => EVERY_DAY.includes(n)).length;

    // ── Report ──────────────────────────────────────────────────────────────
    log(`Catálogo 2026-12 · ${apply ? 'APLICAR (escribe en la base)' : 'SIMULACIÓN (no escribe nada)'}`);
    log(`Base de datos: ${dbLabel}`);
    log('');
    const w1 = Math.max(6, ...changes.map((c) => c.kind.length));
    const w2 = Math.max(8, ...changes.map((c) => c.name.length));
    log(`${'Cambio'.padEnd(w1)} | ${'Producto'.padEnd(w2)} | Detalle`);
    log(`${'-'.repeat(w1)}-+-${'-'.repeat(w2)}-+-${'-'.repeat(7)}`);
    for (const c of changes) log(`${c.kind.padEnd(w1)} | ${c.name.padEnd(w2)} | ${c.detail}`);
    if (changes.length === 0) log('(ningún cambio: ya aplicado)');
    log('');
    const count = (k) => changes.filter((c) => c.kind === k).length;
    log(
      `Resumen: ${count('Renombrado')} renombrados, ${count('Desactivado')} desactivados, ` +
        `${count('Creado')} creados, ${count('Días obligatorios')} cambios de días obligatorios.`,
    );
    log(`Precios borrados: ${pricesToClear}`);
    log(
      `Activos después: ${activeAfter} (esperado ${EXPECTED_ACTIVE}). ` +
        `Obligatorios a diario: ${allDaysAfter} (esperado ${EXPECTED_ALL_DAYS}). ` +
        `Borrados: 0 (nunca se borra).`,
    );
    if (activeAfter !== EXPECTED_ACTIVE || allDaysAfter !== EXPECTED_ALL_DAYS) {
      log('ATENCIÓN: el resultado no coincide con lo esperado. Revisa las notas antes de aplicar.');
    }
    if (notes.length) {
      log('');
      log('Notas:');
      for (const n of notes) log(`- ${n}`);
    }

    if (apply && actions.length && !priceNullable) {
      throw new Error('Falta la migración 026 (precio opcional): despliega la app antes de aplicar.');
    }
    if (apply && actions.length) {
      await client.query('BEGIN');
      try {
        for (const run of actions) await run(client);
        await client.query(
          `INSERT INTO audit_logs (actor_user_id, action, entity_type, entity_id, metadata)
           VALUES (NULL, 'catalogue_2026_12_applied', 'product', NULL, $1::jsonb)`,
          [JSON.stringify({ changes: changes.length, activeAfter, allDaysAfter, pricesCleared: pricesToClear })],
        );
        await client.query('COMMIT');
      } catch (e) {
        await client.query('ROLLBACK');
        throw e;
      }
      log('');
      log('Aplicado.');
    } else if (!apply) {
      log('');
      log('Simulación: no se ha escrito nada. Para aplicar: node scripts/apply-catalogue-2026-12.mjs --apply');
    }

    return {
      changes,
      notes,
      activeAfter,
      allDaysAfter,
      pricesCleared: pricesToClear,
      applied: apply && actions.length > 0,
    };
  } finally {
    if (ownsClient) client.release();
  }
}

/** Host of a connection string, never credentials. */
export function dbHost(url) {
  try {
    const u = new URL(url);
    return `${u.hostname}${u.port ? `:${u.port}` : ''}`;
  } catch {
    return '(URL no válida)';
  }
}

async function main() {
  const root = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
  const { default: dotenv } = await import('dotenv');
  dotenv.config({ path: path.join(root, 'backend', '.env') });
  const url = process.env.DATABASE_URL;
  if (!url) {
    console.error('DATABASE_URL es obligatorio');
    process.exit(1);
  }
  const { default: pg } = await import('pg');
  const pool = new pg.Pool({ connectionString: url });
  try {
    await runCatalogue2026(pool, { apply: process.argv.includes('--apply'), dbLabel: dbHost(url) });
  } finally {
    await pool.end();
  }
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  main().catch((e) => {
    console.error(e);
    process.exit(1);
  });
}
