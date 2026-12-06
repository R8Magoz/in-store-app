/**
 * Test-only: ensure admin + shop user exist on the isolated E2E database.
 * Uses DATABASE_URL (Playwright sets this to DATABASE_URL_TEST / TEST_DATABASE_URL).
 */
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import dotenv from 'dotenv';
import pg from 'pg';
import argon2 from 'argon2';

const root = path.join(path.dirname(fileURLToPath(import.meta.url)), '../..');
dotenv.config({ path: path.join(root, 'backend', '.env') });

const adminEmail = (
  process.env.INITIAL_ADMIN_EMAIL ||
  process.env.E2E_ADMIN_EMAIL ||
  'admin@solana.local'
)
  .trim()
  .toLowerCase();
const adminPassword =
  process.env.E2E_ADMIN_PASSWORD ||
  process.env.INITIAL_ADMIN_PASSWORD ||
  'AdminTemp01';
const userEmail = (process.env.E2E_USER_EMAIL || 'user@solana.local').trim().toLowerCase();
const userPassword = process.env.E2E_USER_PASSWORD || 'UserTemp01ab';

async function upsertUser(pool, { email, password, role, fullName }) {
  const hash = await argon2.hash(password, { type: argon2.argon2id });
  const existing = await pool.query('SELECT id FROM users WHERE lower(trim(email)) = $1', [email]);
  if (existing.rowCount > 0) {
    await pool.query(
      `UPDATE users SET password_hash = $1, role = $2, password_reset_required = false,
         is_active = true, session_version = session_version + 1, updated_at = now()
       WHERE id = $3`,
      [hash, role, existing.rows[0].id],
    );
    return;
  }
  await pool.query(
    `INSERT INTO users (full_name, email, password_hash, role, password_reset_required, is_active)
     VALUES ($1, $2, $3, $4, false, true)`,
    [fullName, email, hash, role],
  );
}

async function main() {
  const url = process.env.DATABASE_URL;
  if (!url) throw new Error('DATABASE_URL es obligatorio para prepare-users');
  if (String(adminPassword).length < 10) {
    throw new Error('Admin password must be at least 10 characters');
  }
  if (String(userPassword).length < 10) {
    throw new Error('User password must be at least 10 characters');
  }

  const pool = new pg.Pool({ connectionString: url });
  try {
    await upsertUser(pool, {
      email: adminEmail,
      password: adminPassword,
      role: 'admin',
      fullName: 'Administrador',
    });
    await upsertUser(pool, {
      email: userEmail,
      password: userPassword,
      role: 'user',
      fullName: 'Usuario Tienda',
    });
    console.log('E2E users ready:', adminEmail, userEmail);
  } finally {
    await pool.end();
  }
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
