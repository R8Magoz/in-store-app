import argon2 from 'argon2';
import { pool } from './db.js';
import { assertConfig, config } from './config.js';

async function seed() {
  assertConfig();
  const email = normalizeEmail(config.initialAdminEmail);
  const plain = config.initialAdminPassword;
  const minLen = config.passwordPolicy.minLength;
  if (!plain || String(plain).length < minLen) {
    throw new Error(`INITIAL_ADMIN_PASSWORD debe tener al menos ${minLen} caracteres`);
  }

  const { rows } = await pool.query('SELECT id FROM users WHERE lower(trim(email)) = $1', [email]);
  if (rows.length > 0) {
    console.log('Seed omitido: ya existe un usuario con email', email);
    await pool.end();
    return;
  }

  const hash = await argon2.hash(plain, { type: argon2.argon2id });
  await pool.query(
    `INSERT INTO users (full_name, email, password_hash, role, password_reset_required, is_active, created_by, updated_by)
     VALUES ($1, $2, $3, 'admin', true, true, NULL, NULL)`,
    ['Administrador', email, hash],
  );

  console.log('Admin sembrado:', email, '(rol: admin, debe cambiar contraseña en primer acceso)');
  await pool.end();
}

function normalizeEmail(e) {
  return String(e || '').trim().toLowerCase();
}

seed().catch((err) => {
  console.error(err);
  process.exit(1);
});
