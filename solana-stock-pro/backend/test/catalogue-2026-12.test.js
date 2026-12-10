import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import { config } from '../src/config.js';
import { pool } from '../src/db.js';
import { seedCatalogue } from '../src/seedMenu.js';
import { insertMovement } from '../src/services/stock.js';
import {
  EXPECTED_ACTIVE,
  EXPECTED_ALL_DAYS,
  dbHost,
  runCatalogue2026,
} from '../../scripts/apply-catalogue-2026-12.mjs';

const here = path.dirname(fileURLToPath(import.meta.url));
/** menu-v4.json as it was before the approved list (81 products). */
const previousMenu = JSON.parse(fs.readFileSync(path.join(here, 'fixtures', 'menu-v4-2026-11.json'), 'utf8'));
/** menu-v4.json as it is now (the approved list). */
const currentMenu = JSON.parse(fs.readFileSync(path.join(here, '..', 'src', 'content', 'menu-v4.json'), 'utf8'));

async function idOf(name) {
  const { rows } = await pool.query(`SELECT id FROM products WHERE name = $1`, [name]);
  return rows[0]?.id;
}

async function scalar(sql, params = []) {
  const { rows } = await pool.query(sql, params);
  return Number(Object.values(rows[0])[0]);
}

async function historySnapshot() {
  const { rows: movements } = await pool.query(
    `SELECT id, product_id, quantity::float8 AS quantity, type FROM stock_movements ORDER BY id`,
  );
  const { rows: lines } = await pool.query(
    `SELECT id, session_id, product_id, counted_qty::float8 AS counted_qty FROM count_lines ORDER BY id`,
  );
  return { movements, lines };
}

describe('approved product list 2026-12 (scripts/apply-catalogue-2026-12.mjs)', () => {
  it('dry-run writes nothing; apply gives 72 active, 28 every day, no deletes, history untouched', async () => {
    // Test database seeded from the previous menu-v4.json.
    await pool.query(`TRUNCATE products, families, units, suppliers RESTART IDENTITY CASCADE`);
    await seedCatalogue(null, previousMenu);
    expect(await scalar(`SELECT COUNT(*) FROM products`)).toBe(81);
    // Live data still has supplier prices: give every link one.
    await pool.query(`UPDATE product_suppliers SET price = 2.5`);
    const pricedLinks = await scalar(`SELECT COUNT(*) FROM product_suppliers WHERE price IS NOT NULL`);
    expect(pricedLinks).toBeGreaterThan(0);

    // History on products that get deactivated, renamed and one that stays as is.
    const levadura = await idOf('Levadura fresca');
    const croissant = await idOf('Croissant (unidad)');
    const pan = await idOf('Pan de masa madre');
    const client = await pool.connect();
    try {
      await client.query('BEGIN');
      for (const productId of [levadura, croissant, pan]) {
        await insertMovement(client, { productId, quantity: 5, type: 'inicial', reason: 'historia' });
      }
      await client.query('COMMIT');
    } finally {
      client.release();
    }
    const { rows: sess } = await pool.query(
      `INSERT INTO count_sessions (status, started_at, closed_at, submitted_at)
       VALUES ('cerrado', now() - interval '3 days', now() - interval '3 days', now() - interval '3 days')
       RETURNING id`,
    );
    for (const productId of [levadura, croissant, pan]) {
      await pool.query(
        `INSERT INTO count_lines (session_id, product_id, counted_qty, reviewed, reviewed_at)
         VALUES ($1, $2, 4, TRUE, now())`,
        [sess[0].id, productId],
      );
    }
    const historyBefore = await historySnapshot();

    // ── Dry-run (default) ────────────────────────────────────────────────
    const out = [];
    const dry = await runCatalogue2026(pool, { dbLabel: dbHost(config.databaseUrl), log: (l) => out.push(l) });
    // Printed so the CI log carries the full dry-run output for the PR.
    console.log(['----- DRY-RUN START -----', ...out, '----- DRY-RUN END -----'].join('\n'));
    expect(out[0]).toMatch(/SIMULACIÓN/);
    expect(out[1]).toBe(`Base de datos: ${dbHost(config.databaseUrl)}`);
    expect(out.join('\n')).not.toMatch(/postgres(ql)?:\/\/|:\/\/[^@\s]+@/); // no credentials
    expect(dry.applied).toBe(false);
    expect(dry.activeAfter).toBe(EXPECTED_ACTIVE);
    expect(dry.allDaysAfter).toBe(EXPECTED_ALL_DAYS);
    expect(dry.notes.filter((n) => /no encontrado/i.test(n))).toEqual([]);
    expect(dry.changes.filter((c) => c.kind === 'Desactivado')).toHaveLength(28);
    expect(dry.changes.filter((c) => c.kind === 'Creado')).toHaveLength(19);
    expect(dry.changes.filter((c) => c.kind === 'Renombrado')).toHaveLength(21);
    expect(dry.pricesCleared).toBe(pricedLinks);
    expect(out).toContain(`Precios borrados: ${pricedLinks}`);
    expect(await scalar(`SELECT COUNT(*) FROM product_suppliers WHERE price IS NOT NULL`)).toBe(pricedLinks);
    // Nothing written.
    expect(await scalar(`SELECT COUNT(*) FROM products`)).toBe(81);
    expect(await scalar(`SELECT COUNT(*) FROM products WHERE is_active`)).toBe(81);
    expect(await idOf('Croissant (unidad)')).toBe(croissant);
    expect(await scalar(`SELECT COUNT(*) FROM suppliers WHERE name IN ('Oxfam Intermón', 'Nomad Coffee')`)).toBe(0);

    // ── Apply ────────────────────────────────────────────────────────────
    const applied = await runCatalogue2026(pool, { apply: true, dbLabel: 'test', log: () => {} });
    expect(applied.applied).toBe(true);

    expect(await scalar(`SELECT COUNT(*) FROM products WHERE is_active`)).toBe(72);
    expect(
      await scalar(`SELECT COUNT(*) FROM products WHERE is_active AND cardinality(compulsory_days) = 7`),
    ).toBe(28);
    expect(
      await scalar(`SELECT COUNT(*) FROM products WHERE is_active AND compulsory_days <> '{1,2,3,4,5,6,7}' AND compulsory_days <> '{1}'`),
    ).toBe(0);
    // 0 hard-deleted: 81 previous rows + 19 new.
    expect(await scalar(`SELECT COUNT(*) FROM products`)).toBe(100);
    expect(await scalar(`SELECT COUNT(*) FROM products WHERE NOT is_active`)).toBe(28);
    // No prices left on any supplier link (existing and new).
    expect(await scalar(`SELECT COUNT(*) FROM product_suppliers WHERE price IS NOT NULL`)).toBe(0);
    expect(await scalar(`SELECT COUNT(*) FROM product_suppliers`)).toBeGreaterThan(pricedLinks);
    // History rows untouched.
    expect(await historySnapshot()).toEqual(historyBefore);

    // Renames keep the row; source_key follows the new name.
    const { rows: renamed } = await pool.query(`SELECT name, source_key, is_active FROM products WHERE id = $1`, [croissant]);
    expect(renamed[0]).toEqual({ name: 'Croissant', source_key: 'croissant', is_active: true });
    // Pan de masa madre keeps its row and stays in kg.
    const { rows: panRow } = await pool.query(
      `SELECT p.name, u.abrev FROM products p JOIN units u ON u.id = p.unit_base_id WHERE p.id = $1`,
      [pan],
    );
    expect(panRow[0]).toEqual({ name: 'Pan de masa madre', abrev: 'kg' });
    const { rows: lev } = await pool.query(`SELECT is_active FROM products WHERE id = $1`, [levadura]);
    expect(lev[0].is_active).toBe(false);

    // "Tomate" is a new row; the old roasting tomato stays as an inactive row.
    const { rows: tomatoes } = await pool.query(
      `SELECT name, is_active FROM products WHERE name IN ('Tomate', 'Tomate (para asar / semi-secar)') ORDER BY name`,
    );
    expect(tomatoes).toEqual([
      { name: 'Tomate', is_active: true },
      { name: 'Tomate (para asar / semi-secar)', is_active: false },
    ]);

    // Families and suppliers.
    const { rows: fams } = await pool.query(`SELECT name, is_active FROM families ORDER BY name`);
    const famByName = Object.fromEntries(fams.map((f) => [f.name, f.is_active]));
    expect(famByName['Conservas']).toBe(false);
    expect(famByName['Aceitunas, aceites y vinagre']).toBe(true);
    expect(famByName['Aceites y vinagre']).toBeUndefined();
    expect(famByName['Café']).toBe(true);
    expect(famByName['Envases']).toBe(true);
    expect(famByName['Empaque']).toBeUndefined();
    expect(
      await scalar(
        `SELECT COUNT(*) FROM products p JOIN families f ON f.id = p.family_id
         WHERE p.name IN ('Vaso de café para llevar con tapa', 'Envase pita') AND f.name = 'Envases'`,
      ),
    ).toBe(2);
    expect(await scalar(`SELECT COUNT(*) FROM products WHERE is_active AND family_id IS NULL`)).toBe(0);
    expect(famByName['Elaboraciones compradas']).toBe(true);
    expect(
      await scalar(
        `SELECT COUNT(*) FROM products p JOIN families f ON f.id = p.family_id
         WHERE p.name IN ('Aceituna verde', 'Aceituna negra') AND f.name = 'Aceitunas, aceites y vinagre'`,
      ),
    ).toBe(2);
    expect(
      await scalar(
        `SELECT COUNT(*) FROM product_suppliers ps
         JOIN products p ON p.id = ps.product_id JOIN suppliers s ON s.id = ps.supplier_id
         WHERE (p.name, s.name) IN (('Café Tierra Madre', 'Oxfam Intermón'), ('Café Entre Ríos', 'Nomad Coffee'),
                                    ('Café descafeinado', 'Oxfam Intermón'), ('Tomate', 'Asentador Mercabarna'))
           AND ps.is_preferred`,
      ),
    ).toBe(4);

    // Running again changes nothing; the updated menu-v4.json seed inserts no duplicates.
    const again = await runCatalogue2026(pool, { dbLabel: 'test', log: () => {} });
    expect(again.changes).toEqual([]);
    await seedCatalogue(null);
    expect(await scalar(`SELECT COUNT(*) FROM products`)).toBe(100);
    expect(await scalar(`SELECT COUNT(*) FROM products WHERE is_active`)).toBe(72);
  });

  it('menu-v4.json alone gives the same list on an empty database', async () => {
    // Every product's family is declared in the file.
    const declared = new Set(currentMenu.families.map((f) => f.name));
    expect(currentMenu.products.filter((p) => !declared.has(p.family)).map((p) => p.name)).toEqual([]);

    await pool.query(`TRUNCATE products, families, units, suppliers RESTART IDENTITY CASCADE`);
    await seedCatalogue(null);
    // No active product without a family, and each one sits in the family the file says.
    expect(await scalar(`SELECT COUNT(*) FROM products WHERE is_active AND family_id IS NULL`)).toBe(0);
    const { rows: seeded } = await pool.query(
      `SELECT p.name, f.name AS family FROM products p LEFT JOIN families f ON f.id = p.family_id WHERE p.is_active`,
    );
    const familyOf = Object.fromEntries(seeded.map((r) => [r.name, r.family]));
    for (const p of currentMenu.products) expect(familyOf[p.name]).toBe(p.family);
    expect(await scalar(`SELECT COUNT(*) FROM products WHERE is_active`)).toBe(72);
    expect(
      await scalar(`SELECT COUNT(*) FROM products WHERE is_active AND cardinality(compulsory_days) = 7`),
    ).toBe(28);
    // The seed writes no prices.
    expect(await scalar(`SELECT COUNT(*) FROM product_suppliers WHERE price IS NOT NULL`)).toBe(0);
    // And the script finds nothing left to do there.
    const plan = await runCatalogue2026(pool, { dbLabel: 'test', log: () => {} });
    expect(plan.changes).toEqual([]);
  });
});
