const ROLES = {
  SUPER_ADMIN: 'super_admin',
  ADMIN: 'admin',
  TIENDA: 'tienda',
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

/** Panel admin (operativo + usuarios): super_admin y admin */
export function requireAdminPanel(req, res, next) {
  return requireRoles(ROLES.SUPER_ADMIN, ROLES.ADMIN)(req, res, next);
}

/** Solo gestión de usuarios (misma ruta, permisos finos en el handler) */
export function requireUsersSection(req, res, next) {
  return requireRoles(ROLES.SUPER_ADMIN, ROLES.ADMIN)(req, res, next);
}

export function canManageTargetRole(actorRole, targetRole) {
  if (actorRole === ROLES.SUPER_ADMIN) return true;
  if (actorRole === ROLES.ADMIN) {
    return targetRole === ROLES.TIENDA;
  }
  return false;
}

export function canAssignRole(actorRole, newRole) {
  if (actorRole === ROLES.SUPER_ADMIN) {
    return [ROLES.SUPER_ADMIN, ROLES.ADMIN, ROLES.TIENDA].includes(newRole);
  }
  if (actorRole === ROLES.ADMIN) {
    return newRole === ROLES.TIENDA;
  }
  return false;
}
