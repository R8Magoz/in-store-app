import { execFileSync } from 'node:child_process';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import { pool } from '../src/db.js';
import { seedMenuContent } from '../src/seedMenu.js';

const backendRoot = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');

async function wipeCatalogue() {
  await pool.query(
    `TRUNCATE TABLE
       guide_ingredients, guide_steps, guides, guide_categories,
       product_suppliers, products, suppliers, families, units
     RESTART IDENTITY CASCADE`,
  );
}

function runSeedCli(extraArgs = []) {
  return execFileSync(process.execPath, ['src/seed.js', ...extraArgs], {
    cwd: backendRoot,
    encoding: 'utf8',
    env: {
      ...process.env,
      NODE_ENV: 'test',
      DATABASE_URL: process.env.TEST_DATABASE_URL || process.env.DATABASE_URL_TEST,
      TEST_DATABASE_URL: process.env.TEST_DATABASE_URL || process.env.DATABASE_URL_TEST,
      SESSION_SECRET: process.env.SESSION_SECRET || 'test-session-secret-at-least-32-chars!!',
    },
  });
}

describe('seed insert-only / first-run-only', () => {
  it('creates the menu on an empty database', async () => {
    await wipeCatalogue();
    const before = await pool.query(`SELECT COUNT(*)::int AS c FROM products`);
    expect(before.rows[0].c).toBe(0);

    await seedMenuContent(null);

    const products = await pool.query(`SELECT COUNT(*)::int AS c FROM products`);
    expect(products.rows[0].c).toBeGreaterThan(50);
    const harina = await pool.query(
      `SELECT name, is_active, source_key FROM products WHERE source_key = $1`,
      ['harina de fuerza'],
    );
    expect(harina.rows).toHaveLength(1);
    expect(harina.rows[0].is_active).toBe(true);

    const families = await pool.query(`SELECT COUNT(*)::int AS c FROM families`);
    const suppliers = await pool.query(`SELECT COUNT(*)::int AS c FROM suppliers`);
    const units = await pool.query(`SELECT COUNT(*)::int AS c FROM units`);
    expect(families.rows[0].c).toBeGreaterThan(0);
    expect(suppliers.rows[0].c).toBeGreaterThan(0);
    expect(units.rows[0].c).toBeGreaterThan(0);
  });

  it('does not change deactivated products, family moves, or merged supplier links after re-seed', async () => {
    await wipeCatalogue();
    await seedMenuContent(null);

    const product = await pool.query(
      `SELECT id, name, family_id, unit_base_id, min_stock, is_active, source_key
       FROM products WHERE source_key = $1`,
      ['harina de fuerza'],
    );
    expect(product.rows).toHaveLength(1);
    const productId = product.rows[0].id;

    const otherFamily = await pool.query(
      `SELECT id FROM families WHERE id <> $1 ORDER BY name LIMIT 1`,
      [product.rows[0].family_id],
    );
    expect(otherFamily.rows[0]?.id).toBeTruthy();
    const newFamilyId = otherFamily.rows[0].id;

    await pool.query(
      `UPDATE products SET is_active = FALSE, family_id = $1, min_stock = 99, updated_at = now()
       WHERE id = $2`,
      [newFamilyId, productId],
    );

    const link = await pool.query(
      `SELECT id, supplier_id, purchase_format, price::float8 AS price, is_preferred
       FROM product_suppliers WHERE product_id = $1 AND is_preferred = TRUE LIMIT 1`,
      [productId],
    );
    expect(link.rows).toHaveLength(1);
    const oldSupplierId = link.rows[0].supplier_id;

    const mergeTarget = await pool.query(
      `SELECT id, order_notes FROM suppliers WHERE id <> $1 ORDER BY name LIMIT 1`,
      [oldSupplierId],
    );
    expect(mergeTarget.rows[0]?.id).toBeTruthy();
    const keepSupplierId = mergeTarget.rows[0].id;

    // Simulate Fusionar: reassign the preferred link to another supplier and deactivate the old one.
    await pool.query(`DELETE FROM product_suppliers WHERE product_id = $1 AND supplier_id = $2`, [
      productId,
      keepSupplierId,
    ]);
    await pool.query(
      `UPDATE product_suppliers SET supplier_id = $1, purchase_format = 'Fusionado admin',
         price = 1.23, updated_at = now()
       WHERE id = $2`,
      [keepSupplierId, link.rows[0].id],
    );
    await pool.query(
      `UPDATE suppliers SET is_active = FALSE, order_notes = 'Fusionado en Ajustes', updated_at = now()
       WHERE id = $1`,
      [oldSupplierId],
    );
    await pool.query(
      `UPDATE suppliers SET order_notes = 'Notas del admin tras fusionar', updated_at = now()
       WHERE id = $1`,
      [keepSupplierId],
    );

    const snapshot = async () => {
      const p = await pool.query(
        `SELECT id, name, family_id, unit_base_id, min_stock::float8 AS min_stock, is_active, source_key
         FROM products WHERE id = $1`,
        [productId],
      );
      const ps = await pool.query(
        `SELECT id, supplier_id, purchase_format, price::float8 AS price, is_preferred
         FROM product_suppliers WHERE product_id = $1 ORDER BY id`,
        [productId],
      );
      const oldS = await pool.query(
        `SELECT id, is_active, order_notes FROM suppliers WHERE id = $1`,
        [oldSupplierId],
      );
      const keepS = await pool.query(
        `SELECT id, is_active, order_notes FROM suppliers WHERE id = $1`,
        [keepSupplierId],
      );
      return {
        product: p.rows[0],
        links: ps.rows,
        oldSupplier: oldS.rows[0],
        keepSupplier: keepS.rows[0],
      };
    };

    const before = await snapshot();
    expect(before.product.is_active).toBe(false);
    expect(before.product.family_id).toBe(newFamilyId);
    expect(before.product.min_stock).toBe(99);
    expect(before.links[0].supplier_id).toBe(keepSupplierId);
    expect(before.links[0].purchase_format).toBe('Fusionado admin');
    expect(before.oldSupplier.is_active).toBe(false);
    expect(before.oldSupplier.order_notes).toBe('Fusionado en Ajustes');
    expect(before.keepSupplier.order_notes).toBe('Notas del admin tras fusionar');

    // Re-seed as on a process restart (plain CLI skips when products exist).
    const plainOut = runSeedCli([]);
    expect(plainOut).toMatch(/omitido|ya hay productos/i);

    // Even with --force-insert-missing, existing rows must stay untouched.
    await seedMenuContent(null);
    runSeedCli(['--force-insert-missing']);

    const after = await snapshot();
    expect(after.product).toEqual(before.product);
    expect(after.links).toEqual(before.links);
    expect(after.oldSupplier).toEqual(before.oldSupplier);
    expect(after.keepSupplier).toEqual(before.keepSupplier);
  });

  it('CLI plain seed inserts the menu only when the catalogue is empty', async () => {
    await wipeCatalogue();
    runSeedCli([]);
    const first = await pool.query(`SELECT COUNT(*)::int AS c FROM products`);
    expect(first.rows[0].c).toBeGreaterThan(50);

    const countBefore = first.rows[0].c;
    runSeedCli([]);
    const second = await pool.query(`SELECT COUNT(*)::int AS c FROM products`);
    expect(second.rows[0].c).toBe(countBefore);
  });
});
