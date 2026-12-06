import { pool } from '../db.js';
import { clearElevation, elevationActive, touchElevation } from './elevation.js';

const ROLES = {
  ADMIN: 'admin',
  USER: 'user',
};

export { ROLES };

/**
 * @param {...string} allowedRoles
 */
export function requireRoles(...allowedRoles) {
  return (req, res, next) => {
    if (!req.user) {
      return res.status(401).json({ error: 'No autenticado' });
    }
    if (!allowedRoles.includes(req.user.role)) {
      return res.status(403).json({ error: 'No autorizado' });
    }
    next();
  };
}

/**
 * Admin role, or Modo encargado elevation on the Tienda session.
 * Re-checks on each request that the elevated admin is still active and still admin.
 */
export async function requireAdmin(req, res, next) {
  if (!req.user) {
    return res.status(401).json({ error: 'No autenticado' });
  }
  if (req.user.role === ROLES.ADMIN) {
    return next();
  }
  if (!elevationActive(req.session)) {
    return res.status(403).json({ error: 'No autorizado' });
  }
  try {
    const { rows } = await pool.query(
      `SELECT id, role, is_active AS "isActive" FROM users WHERE id = $1`,
      [req.session.elevatedAdminId],
    );
    const admin = rows[0];
    if (!admin || !admin.isActive || admin.role !== ROLES.ADMIN) {
      clearElevation(req.session);
      return res.status(403).json({ error: 'No autorizado' });
    }
    touchElevation(req.session);
    return next();
  } catch (e) {
    return next(e);
  }
}

/** Role used for authorization: elevation acts as admin without changing the Tienda userId. */
export function effectiveRole(req) {
  if (!req?.user) return null;
  if (req.user.role === ROLES.ADMIN) return ROLES.ADMIN;
  if (elevationActive(req.session)) {
    touchElevation(req.session);
    return ROLES.ADMIN;
  }
  return req.user.role;
}

export function isValidRole(role) {
  return role === ROLES.ADMIN || role === ROLES.USER;
}

/** Admin puede asignar cualquiera de los dos roles */
export function canAssignRole(actorRole, newRole) {
  if (actorRole !== ROLES.ADMIN) return false;
  return isValidRole(newRole);
}

/** Admin puede gestionar cualquier cuenta */
export function canManageTargetRole(actorRole, _targetRole) {
  return actorRole === ROLES.ADMIN;
}
