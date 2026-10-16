import argon2 from 'argon2';
import { pool } from './db.js';
import { assertConfig, config } from './config.js';

async function upsertTestUser({ email, password, role, fullName }) {
  const hash = await argon2.hash(password, { type: argon2.argon2id });
  const existing = await pool.query('SELECT id FROM users WHERE lower(trim(email)) = $1', [email]);
  if (existing.rowCount > 0) {
    await pool.query(
      `UPDATE users SET password_hash = $1, role = $2, password_reset_required = false,
         is_active = true, session_version = session_version + 1, updated_at = now()
       WHERE id = $3`,
      [hash, role, existing.rows[0].id],
    );
    return 'updated';
  }
  await pool.query(
    `INSERT INTO users (full_name, email, password_hash, role, password_reset_required, is_active, created_by, updated_by)
     VALUES ($1, $2, $3, $4, false, true, NULL, NULL)`,
    [fullName, email, hash, role],
  );
  return 'created';
}

async function seedProductionAdmin() {
  const email = normalizeEmail(config.initialAdminEmail);
  const plain = config.initialAdminPassword;
  const minLen = config.passwordPolicy.minLength;
  if (!plain || String(plain).length < minLen) {
    throw new Error(`INITIAL_ADMIN_PASSWORD debe tener al menos ${minLen} caracteres`);
  }

  const { rows } = await pool.query('SELECT id FROM users WHERE lower(trim(email)) = $1', [email]);
  if (rows.length > 0) {
    console.log('Seed omitido: ya existe un usuario con email', email);
    return;
  }

  const hash = await argon2.hash(plain, { type: argon2.argon2id });
  await pool.query(
    `INSERT INTO users (full_name, email, password_hash, role, password_reset_required, is_active, created_by, updated_by)
     VALUES ($1, $2, $3, 'admin', true, true, NULL, NULL)`,
    ['Administrador', email, hash],
  );

  console.log('Admin sembrado:', email, '(rol: admin, debe cambiar contraseña en primer acceso)');
}

async function seedTestMode() {
  const password = config.passwordPolicy.defaultPassword || '0000';
  const adminEmail = normalizeEmail(config.initialAdminEmail);
  const userEmail = 'usuario@solana.test';

  await upsertTestUser({
    email: adminEmail,
    password,
    role: 'admin',
    fullName: 'Administrador',
  });
  await upsertTestUser({
    email: userEmail,
    password,
    role: 'user',
    fullName: 'Usuario Tienda',
  });

  console.log('MODO PRUEBA: contraseña 0000');
  console.log('Admin de prueba:', adminEmail);
  console.log('Usuario de prueba:', userEmail);
}

async function seed() {
  assertConfig();
  if (config.authTestMode) {
    await seedTestMode();
  } else {
    await seedProductionAdmin();
  }
  await pool.end();
}

function normalizeEmail(e) {
  return String(e || '').trim().toLowerCase();
}

seed().catch((err) => {
  console.error(err);
  process.exit(1);
});
