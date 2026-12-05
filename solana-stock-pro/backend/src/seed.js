import argon2 from 'argon2';
import { pool } from './db.js';
import { assertConfig, config } from './config.js';
import { seedMenuContent } from './seedMenu.js';

async function seedAdmin() {
  const email = normalizeEmail(config.initialAdminEmail);
  const plain = config.initialAdminPassword;
  const minLen = config.passwordPolicy.minLength;
  if (!plain || String(plain).length < minLen) {
    throw new Error(`INITIAL_ADMIN_PASSWORD debe tener al menos ${minLen} caracteres`);
  }

  const { rows } = await pool.query('SELECT id FROM users WHERE lower(trim(email)) = $1', [email]);
  if (rows.length > 0) {
    console.log('Seed admin omitido: ya existe', email);
    return rows[0].id;
  }

  const hash = await argon2.hash(plain, { type: argon2.argon2id });
  const inserted = await pool.query(
    `INSERT INTO users (full_name, email, password_hash, role, password_reset_required, is_active, created_by, updated_by)
     VALUES ($1, $2, $3, 'admin', true, true, NULL, NULL)
     RETURNING id`,
    ['Administrador', email, hash],
  );
  console.log('Admin sembrado:', email, '(rol: admin, debe cambiar contraseña en primer acceso)');
  return inserted.rows[0].id;
}

function normalizeEmail(e) {
  return String(e || '').trim().toLowerCase();
}

async function seed() {
  assertConfig();
  const adminId = await seedAdmin();
  let actorId = adminId;
  if (!actorId) {
    const { rows } = await pool.query(
      `SELECT id FROM users WHERE role = 'admin' AND is_active = TRUE ORDER BY created_at ASC LIMIT 1`,
    );
    actorId = rows[0]?.id || null;
  }
  await seedMenuContent(actorId);
  await pool.end();
}

seed().catch((err) => {
  console.error(err);
  process.exit(1);
});
