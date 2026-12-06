/** Modo encargado: short elevation on top of the Tienda session. */

export const ELEVATION_IDLE_MS = 10 * 60 * 1000;

export function clearElevation(session) {
  if (!session) return;
  delete session.elevatedAdminId;
  delete session.elevatedAt;
}

/** Refresh idle timer while elevation is active. */
export function touchElevation(session) {
  if (session?.elevatedAdminId) {
    session.elevatedAt = Date.now();
  }
}

/**
 * Returns true if the session still has a valid elevation.
 * Clears stale elevation (idle > 10 minutes).
 */
export function elevationActive(session) {
  if (!session?.elevatedAdminId || !session.elevatedAt) return false;
  if (Date.now() - Number(session.elevatedAt) > ELEVATION_IDLE_MS) {
    clearElevation(session);
    return false;
  }
  return true;
}
