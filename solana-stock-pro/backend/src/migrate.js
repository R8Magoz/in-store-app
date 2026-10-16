import { pool } from './db.js';
import { assertConfig } from './config.js';
import { runMigrations } from './runMigrations.js';

async function run() {
  assertConfig();
  await runMigrations(pool);
  console.log('Migraciones al día.');
  await pool.end();
}

run().catch((err) => {
  console.error(err);
  process.exit(1);
});
