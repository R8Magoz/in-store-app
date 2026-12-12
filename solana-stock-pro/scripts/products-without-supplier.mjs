#!/usr/bin/env node
/**
 * Read only: count and list the products that have no supplier (no preferred link in
 * product_suppliers), active ones first. It never writes. Run it before the later migration that
 * makes a supplier compulsory in the database; that migration waits until the count is 0.
 *
 * Usage:
 *   node scripts/products-without-supplier.mjs
 *
 * Uses DATABASE_URL from env or backend/.env.
 */
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import dotenv from 'dotenv';
import pg from 'pg';

const root = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
dotenv.config({ path: path.join(root, 'backend', '.env') });

const url = process.env.DATABASE_URL;
if (!url) {
  console.error('DATABASE_URL es obligatorio');
  process.exit(1);
}

const pool = new pg.Pool({ connectionString: url });
try {
  const { rows } = await pool.query(
    `SELECT p.name, p.is_active, f.name AS family
       FROM products p
       LEFT JOIN families f ON f.id = p.family_id
      WHERE NOT EXISTS (
        SELECT 1 FROM product_suppliers ps WHERE ps.product_id = p.id AND ps.is_preferred = TRUE
      )
      ORDER BY p.is_active DESC, f.name NULLS LAST, p.name`,
  );
  const active = rows.filter((r) => r.is_active);
  console.log(`Productos sin proveedor: ${rows.length} (activos: ${active.length}, inactivos: ${rows.length - active.length})`);
  for (const r of rows) {
    console.log(`  ${r.is_active ? 'activo  ' : 'inactivo'}  ${r.family || 'Sin familia'}: ${r.name}`);
  }
} finally {
  await pool.end();
}
