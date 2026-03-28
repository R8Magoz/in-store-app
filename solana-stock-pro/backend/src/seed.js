import argon2 from 'argon2';
import { pool } from './db.js';
import { assertConfig, config } from './config.js';

async function seed() {
  assertConfig();
  const email = normalizeEmail(config.initialSuperAdminEmail);
  const plain = config.initialSuperAdminPassword;
  if (!plain || String(plain).length < 10) {
    throw new Error('INITIAL_SUPER_ADMIN_PASSWORD debe tener al menos 10 caracteres');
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
     VALUES ($1, $2, $3, 'super_admin', true, true, NULL, NULL)`,
    ['Super admin', email, hash],
  );

  console.log('Super admin sembrado:', email, '(rol: super_admin, debe cambiar contraseña en primer acceso)');
  await pool.end();
}

function normalizeEmail(e) {
  return String(e || '').trim().toLowerCase();
}

seed().catch((err) => {
  console.error(err);
  process.exit(1);
});
