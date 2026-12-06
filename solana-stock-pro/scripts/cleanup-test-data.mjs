#!/usr/bin/env node
/**
 * Soft-deactivate E2E / scratch test rows. Dry-run by default; pass --apply to write.
 *
 * Targets:
 * - products whose name starts with "E2E" or "Nuevo producto" + digits
 * - employees whose name starts with "E2E"
 * - count_sessions counted by those employees (status → cancelado; no hard delete)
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

const employeeSql = `
  SELECT id, name, is_active
  FROM employees
  WHERE name ~* '^E2E(\\s|$)'
  ORDER BY name
`;

const sessionSql = `
  SELECT cs.id, cs.status, cs.counted_by_name, cs.submitted_at, cs.closed_at
  FROM count_sessions cs
  WHERE cs.counted_by_name ~* '^E2E(\\s|$)'
     OR cs.counted_by_employee_id IN (
          SELECT id FROM employees WHERE name ~* '^E2E(\\s|$)'
        )
  ORDER BY cs.submitted_at DESC NULLS LAST, cs.started_at DESC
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
  const employees = (await pool.query(employeeSql)).rows;
  const sessions = (await pool.query(sessionSql)).rows;
  const users = (await pool.query(userSql)).rows;

  console.log(`Mode: ${apply ? 'APPLY (soft only)' : 'DRY-RUN (no writes)'}`);
  console.log(`Database: ${url.replace(/:[^:@/]+@/, ':***@')}`);
  console.log('');
  console.log(`Products matching E2E / "Nuevo producto <digits>": ${products.length}`);
  for (const p of products) {
    console.log(`  - [${p.is_active ? 'active' : 'inactive'}] ${p.name} (${p.id})`);
  }
  console.log('');
  console.log(`Employees matching E2E*: ${employees.length}`);
  for (const e of employees) {
    console.log(`  - [${e.is_active ? 'active' : 'inactive'}] ${e.name} (${e.id})`);
  }
  console.log('');
  console.log(`Count sessions by E2E employees / names: ${sessions.length}`);
  for (const s of sessions) {
    console.log(
      `  - [${s.status}] ${s.counted_by_name || '—'} @ ${s.submitted_at || s.closed_at || '—'} (${s.id})`,
    );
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
    console.log('No changes written. Re-run with --apply to soft-deactivate / cancel the rows above.');
    process.exit(0);
  }

  const prodUp = await pool.query(
    `UPDATE products SET is_active = FALSE, updated_at = now()
     WHERE name ~* '^(E2E(\\s|$)|Nuevo producto\\s+[0-9])' AND is_active = TRUE
     RETURNING id`,
  );
  const empUp = await pool.query(
    `UPDATE employees SET is_active = FALSE, updated_at = now()
     WHERE name ~* '^E2E(\\s|$)' AND is_active = TRUE
     RETURNING id`,
  );
  const sessUp = await pool.query(
    `UPDATE count_sessions
     SET status = 'cancelado'
     WHERE status <> 'cancelado'
       AND (
         counted_by_name ~* '^E2E(\\s|$)'
         OR counted_by_employee_id IN (SELECT id FROM employees WHERE name ~* '^E2E(\\s|$)')
       )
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
  console.log(`Soft-deactivated employees: ${empUp.rowCount}`);
  console.log(`Cancelled count sessions: ${sessUp.rowCount}`);
  console.log(`Soft-deactivated users: ${userUp.rowCount}`);
} finally {
  await pool.end();
}
