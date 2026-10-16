import { afterAll, beforeEach } from 'vitest';
import { pool } from '../src/db.js';
import { truncateTables } from './helpers/truncate.js';

beforeEach(async () => {
  await truncateTables(pool);
});

afterAll(async () => {
  await pool.end();
});
