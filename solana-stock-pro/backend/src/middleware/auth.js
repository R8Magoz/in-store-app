import { pool } from '../db.js';
import { elevationActive } from './elevation.js';

/**
 * Carga el usuario desde BD y comprueba que siga activo.
 * La sesión solo guarda userId; la autorización real usa req.user.
 * Modo encargado (elevatedAdminId) is cleared here when idle > 10 minutes.
 */
export async function requireAuth(req, res, next) {
  const userId = req.session?.userId;
  if (!userId) {
    return res.status(401).json({ error: 'No autenticado' });
  }

  try {
    const { rows } = await pool.query(
      `SELECT id, email, full_name AS "fullName", role, password_reset_required AS "passwordResetRequired",
              is_active AS "isActive", last_login_at AS "lastLoginAt",
              created_at AS "createdAt", updated_at AS "updatedAt",
              session_version AS "sessionVersion"
       FROM users WHERE id = $1`,
      [userId],
    );
    const user = rows[0];
    if (!user || !user.isActive) {
      await new Promise((resolve) => req.session.destroy(() => resolve()));
      return res.status(401).json({ error: 'Sesión inválida o usuario desactivado' });
    }
    if (req.session.sessionVersion !== user.sessionVersion) {
      await new Promise((resolve) => req.session.destroy(() => resolve()));
      return res.status(401).json({ error: 'Sesión caducada. Vuelve a iniciar sesión.' });
    }
    req.user = user;
    req.elevated = elevationActive(req.session);
    next();
  } catch (e) {
    next(e);
  }
}
