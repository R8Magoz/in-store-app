/**
 * Test-only: clear app tables between tests. Never import from src/.
 * Leaves schema_migrations intact.
 * @param {import('pg').Pool} pool
 */
export async function truncateTables(pool) {
  await pool.query(
    `TRUNCATE TABLE audit_logs, session, users,
      stock_movements, count_lines, count_sessions,
      purchase_order_lines, purchase_orders
     RESTART IDENTITY CASCADE`,
  );
  // CASCADE may clear the single-row settings; restore defaults for subsequent tests.
  await pool.query(
    `INSERT INTO app_settings (id) VALUES (1)
     ON CONFLICT (id) DO NOTHING`,
  );
}
