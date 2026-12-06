import { config } from '../config.js';

export function parseCountFrequency(value, fallback = 'daily') {
  if (value === undefined || value === null || value === '') return fallback;
  const v = String(value).toLowerCase();
  if (v === 'daily' || v === 'weekly') return v;
  return null;
}

/** @returns {{ ok: true, weekday: number|null } | { ok: false, error: string }} */
export function parseCountWeekday(frequency, value) {
  if (frequency !== 'weekly') {
    return { ok: true, weekday: null };
  }
  if (value === undefined || value === null || value === '') {
    return { ok: false, error: 'El día de la semana es obligatorio para productos semanales' };
  }
  const n = Number(value);
  if (!Number.isInteger(n) || n < 0 || n > 6) {
    return { ok: false, error: 'El día de la semana debe ser un número de 0 (lunes) a 6 (domingo)' };
  }
  return { ok: true, weekday: n };
}

export function parseCountOrder(value, fallback = 0) {
  if (value === undefined || value === null || value === '') return fallback;
  const n = Number(value);
  if (!Number.isFinite(n)) return null;
  return Math.trunc(n);
}

/**
 * Block unit changes when movements exist, unless AUTH_TEST_MODE.
 * @returns {Promise<{ allowed: true, warn?: string } | { allowed: false, error: string }>}
 */
export async function checkUnitChange(client, productId, previousUnitId, nextUnitId) {
  const prev = previousUnitId || null;
  const next = nextUnitId || null;
  if (prev === next) return { allowed: true };

  const { rows } = await client.query(
    `SELECT 1 FROM stock_movements WHERE product_id = $1 LIMIT 1`,
    [productId],
  );
  if (rows.length === 0) return { allowed: true };

  if (config.authTestMode) {
    return {
      allowed: true,
      warn: 'Las cantidades anteriores quedarán en la unidad antigua',
    };
  }

  return {
    allowed: false,
    error: 'Esta unidad no se puede cambiar porque el producto ya tiene movimientos de stock.',
  };
}
