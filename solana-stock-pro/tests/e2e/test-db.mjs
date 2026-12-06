/**
 * Shared helper: resolve the isolated E2E / unit-test Postgres URL.
 * Prefer DATABASE_URL_TEST, then TEST_DATABASE_URL. Never fall back to DATABASE_URL.
 */
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import dotenv from 'dotenv';

const root = path.join(path.dirname(fileURLToPath(import.meta.url)), '../..');
dotenv.config({ path: path.join(root, 'backend', '.env') });

const DEFAULT_TEST_DB = 'postgresql://solana:solana@127.0.0.1:5432/solana_stock_test';

export function resolveTestDatabaseUrl() {
  return (
    process.env.DATABASE_URL_TEST ||
    process.env.TEST_DATABASE_URL ||
    DEFAULT_TEST_DB
  );
}

/** True when host is loopback (IPv4/IPv6/localhost). */
export function isLocalhostUrl(raw) {
  try {
    const u = new URL(raw);
    const host = (u.hostname || '').toLowerCase();
    return host === 'localhost' || host === '127.0.0.1' || host === '::1' || host === '[::1]';
  } catch {
    return false;
  }
}

/**
 * Refuse remote E2E unless E2E_ALLOW_REMOTE=1 (dedicated test DB only).
 * @param {string} apiBase e.g. http://127.0.0.1:4000
 */
export function assertE2eApiAllowed(apiBase) {
  if (isLocalhostUrl(apiBase)) return;
  if (process.env.E2E_ALLOW_REMOTE === '1') {
    console.warn(
      '[e2e] E2E_ALLOW_REMOTE=1 — ensure this API uses a dedicated test database, never staging/production.',
    );
    return;
  }
  throw new Error(
    `E2E refused: API base "${apiBase}" is not localhost. ` +
      `Point Playwright at a local API (test DB), or set E2E_ALLOW_REMOTE=1 for a dedicated remote test database.`,
  );
}
