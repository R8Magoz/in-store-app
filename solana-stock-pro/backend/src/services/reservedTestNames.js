import { config } from '../config.js';

/**
 * True when DATABASE_URL points at a Render-hosted Postgres
 * (external hostname like dpg-….render.com).
 * @param {string} [databaseUrl]
 */
export function isRenderDatabaseUrl(databaseUrl = config.databaseUrl) {
  if (!databaseUrl) return false;
  try {
    const host = new URL(databaseUrl).hostname.toLowerCase();
    return host.includes('render.com') || host.startsWith('dpg-');
  } catch {
    return false;
  }
}

/**
 * Production or Render-hosted DB must not accept E2E / Playwright scratch names.
 * Local / CI test DBs remain allowed.
 */
export function mustBlockReservedTestNames() {
  return process.env.NODE_ENV === 'production' || isRenderDatabaseUrl();
}

/**
 * @param {string} name
 * @returns {boolean}
 */
export function isReservedTestName(name) {
  return /^\s*E2E(\s|$)/i.test(String(name || ''));
}

/**
 * @param {string} name
 * @returns {{ ok: true } | { ok: false, status: number, error: string }}
 */
export function assertAllowedEntityName(name) {
  if (mustBlockReservedTestNames() && isReservedTestName(name)) {
    return { ok: false, status: 400, error: 'Nombre reservado para pruebas' };
  }
  return { ok: true };
}
