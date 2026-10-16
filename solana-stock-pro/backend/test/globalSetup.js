import pg from 'pg';
import { runMigrations } from '../src/runMigrations.js';

/**
 * Run migrations once against TEST_DATABASE_URL before the suite.
 */
export default async function globalSetup() {
  const url =
    process.env.TEST_DATABASE_URL ||
    'postgresql://solana:solana@127.0.0.1:5432/solana_stock_test';
  const pool = new pg.Pool({ connectionString: url });
  try {
    await runMigrations(pool);
  } finally {
    await pool.end();
  }
}
