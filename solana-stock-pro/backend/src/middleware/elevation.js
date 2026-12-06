/** Modo encargado: short elevation on top of the Tienda session. */

export const ELEVATION_IDLE_MS = 10 * 60 * 1000;

/** Tienda tablet (role user): long-lived rolling session. */
export const TIENDA_SESSION_MS = 90 * 24 * 60 * 60 * 1000;

/** Direct admin login: shorter rolling session. */
export const ADMIN_SESSION_MS = 14 * 24 * 60 * 60 * 1000;

export function sessionMaxAgeForRole(role) {
  return role === 'admin' ? ADMIN_SESSION_MS : TIENDA_SESSION_MS;
}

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

/**
 * Who did this action: elevated admin when Modo encargado is active, else the session user.
 * Use for created_by, updated_by, actorUserId and other attribution fields.
 * Keep req.user.id for "whose session is this" checks.
 */
export function actorUserId(req) {
  if (elevationActive(req.session) && req.session.elevatedAdminId) {
    return req.session.elevatedAdminId;
  }
  return req.user.id;
}
