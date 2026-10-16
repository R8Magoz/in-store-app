import argon2 from 'argon2';

/**
 * Insert a user for tests.
 * @param {import('pg').Pool} pool
 * @param {{ email: string, password: string, role?: string, isActive?: boolean, passwordResetRequired?: boolean, fullName?: string }} opts
 */
export async function insertUser(pool, opts) {
  const hash = await argon2.hash(opts.password, { type: argon2.argon2id });
  const { rows } = await pool.query(
    `INSERT INTO users (full_name, email, password_hash, role, password_reset_required, is_active)
     VALUES ($1, $2, $3, $4, $5, $6)
     RETURNING id, email, role, password_reset_required, is_active, session_version`,
    [
      opts.fullName ?? 'Test User',
      opts.email.trim().toLowerCase(),
      hash,
      opts.role ?? 'user',
      opts.passwordResetRequired ?? false,
      opts.isActive ?? true,
    ],
  );
  return rows[0];
}
