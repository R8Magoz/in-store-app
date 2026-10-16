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

/** Gestión de usuarios y panel admin: solo rol admin */
export function requireAdmin(req, res, next) {
  return requireRoles(ROLES.ADMIN)(req, res, next);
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
