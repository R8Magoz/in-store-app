/**
 * Test-only: clear app tables between tests. Never import from src/.
 * Leaves schema_migrations intact.
 * @param {import('pg').Pool} pool
 */
export async function truncateTables(pool) {
  await pool.query('TRUNCATE TABLE audit_logs, session, users RESTART IDENTITY CASCADE');
}
