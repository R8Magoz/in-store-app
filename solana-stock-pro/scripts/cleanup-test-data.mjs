#!/usr/bin/env node
/**
 * Soft-deactivate E2E / scratch test rows. Dry-run by default; pass --apply to write.
 *
 * Targets:
 * - products whose name starts with "E2E" or "Nuevo producto" + digits
 * - users with @example.com or dbg- emails (never hard-delete)
 *
 * Uses DATABASE_URL from env or backend/.env (the shared app DB you want cleaned).
 */
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import dotenv from 'dotenv';
import pg from 'pg';

const root = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
dotenv.config({ path: path.join(root, 'backend', '.env') });

const apply = process.argv.includes('--apply');
const url = process.env.DATABASE_URL;
if (!url) {
  console.error('DATABASE_URL es obligatorio');
  process.exit(1);
}

const productSql = `
  SELECT id, name, is_active
  FROM products
  WHERE name ~* '^(E2E(\\s|$)|Nuevo producto\\s+[0-9])'
  ORDER BY name
`;

const userSql = `
  SELECT id, email, full_name, is_active
  FROM users
  WHERE lower(email) LIKE '%@example.com'
     OR lower(email) LIKE 'dbg-%'
  ORDER BY email
`;

const pool = new pg.Pool({ connectionString: url });
try {
  const products = (await pool.query(productSql)).rows;
  const users = (await pool.query(userSql)).rows;

  console.log(`Mode: ${apply ? 'APPLY (soft-deactivate)' : 'DRY-RUN (no writes)'}`);
  console.log(`Database: ${url.replace(/:[^:@/]+@/, ':***@')}`);
  console.log('');
  console.log(`Products matching E2E / "Nuevo producto <digits>": ${products.length}`);
  for (const p of products) {
    console.log(`  - [${p.is_active ? 'active' : 'inactive'}] ${p.name} (${p.id})`);
  }
  console.log('');
  console.log(`Users @example.com / dbg-*: ${users.length}`);
  for (const u of users) {
    console.log(
      `  - [${u.is_active ? 'active' : 'inactive'}] ${u.full_name || '—'} <${u.email}> (${u.id})`,
    );
  }

  if (!apply) {
    console.log('');
    console.log('No changes written. Re-run with --apply to soft-deactivate the rows above.');
    process.exit(0);
  }

  const prodUp = await pool.query(
    `UPDATE products SET is_active = FALSE, updated_at = now()
     WHERE name ~* '^(E2E(\\s|$)|Nuevo producto\\s+[0-9])' AND is_active = TRUE
     RETURNING id`,
  );
  const userUp = await pool.query(
    `UPDATE users SET is_active = FALSE, updated_at = now()
     WHERE (lower(email) LIKE '%@example.com' OR lower(email) LIKE 'dbg-%')
       AND is_active = TRUE
     RETURNING id`,
  );
  console.log('');
  console.log(`Soft-deactivated products: ${prodUp.rowCount}`);
  console.log(`Soft-deactivated users: ${userUp.rowCount}`);
} finally {
  await pool.end();
}
