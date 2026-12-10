import { pool } from './db.js';
import { assertConfig } from './config.js';
import { seedAdmin } from './seedAdmin.js';

async function main() {
  assertConfig();
  await seedAdmin();
  await pool.end();
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
