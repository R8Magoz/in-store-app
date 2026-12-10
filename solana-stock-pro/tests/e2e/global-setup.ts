import { execFileSync } from 'node:child_process';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import pg from 'pg';
import { assertE2eApiAllowed, resolveTestDatabaseUrl } from './test-db.mjs';

const root = path.join(path.dirname(fileURLToPath(import.meta.url)), '../..');

export default async function globalSetup() {
  const apiBase = process.env.E2E_API_BASE || 'http://127.0.0.1:4000';
  assertE2eApiAllowed(apiBase);

  const testDbUrl = resolveTestDatabaseUrl();
  process.env.DATABASE_URL = testDbUrl;
  process.env.DATABASE_URL_TEST = testDbUrl;
  process.env.TEST_DATABASE_URL = testDbUrl;

  const env = { ...process.env, DATABASE_URL: testDbUrl };
  execFileSync(process.execPath, [path.join(root, 'backend/src/migrate.js')], {
    cwd: path.join(root, 'backend'),
    stdio: 'inherit',
    env,
  });
  // Insert-only catalogue seed: fills missing menu rows, never overwrites live edits.
  execFileSync(process.execPath, [path.join(root, 'backend/src/seed.js'), '--force-insert-missing'], {
    cwd: path.join(root, 'backend'),
    stdio: 'inherit',
    env,
  });

  execFileSync(process.execPath, [path.join(root, 'tests/e2e/prepare-users.mjs')], {
    cwd: root,
    stdio: 'inherit',
    env,
  });
}
