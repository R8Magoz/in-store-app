import { Router } from 'express';
import argon2 from 'argon2';
import { config } from '../config.js';
import { pool } from '../db.js';
import { requireAuth } from '../middleware/auth.js';
import {
  actorUserId,
  clearElevation,
  elevationActive,
  ELEVATION_IDLE_MS,
  sessionMaxAgeForRole,
  touchElevation,
} from '../middleware/elevation.js';
import { loginRateLimiter } from '../middleware/rateLimit.js';
import { ACTIONS, writeAudit } from '../services/audit.js';

const router = Router();

function normalizeEmail(email) {
  return String(email || '').trim().toLowerCase();
}

function sessionPayload(user) {
  return {
    userId: user.id,
    email: user.email,
    role: user.role,
    passwordResetRequired: user.password_reset_required,
    sessionVersion: user.session_version,
  };
}

async function regenerateSession(req, user, extra = {}) {
  return new Promise((resolve, reject) => {
    req.session.regenerate((err) => {
      if (err) return reject(err);
      Object.assign(req.session, sessionPayload(user), extra);
      req.session.cookie.maxAge = sessionMaxAgeForRole(user.role);
      req.session.save((e2) => (e2 ? reject(e2) : resolve()));
    });
  });
}

router.get('/policy', (_req, res) => {
  res.json({
    testMode: config.authTestMode,
    minLength: config.passwordPolicy.minLength,
  });
});

router.post('/login', loginRateLimiter, async (req, res, next) => {
  try {
    const email = normalizeEmail(req.body?.email);
    const password = req.body?.password;
    if (!email || !password) {
      return res.status(400).json({ error: 'Email y contraseña son obligatorios' });
    }

    const { rows } = await pool.query(
      `SELECT id, email, full_name, password_hash, role, password_reset_required, is_active, last_login_at, session_version
       FROM users WHERE lower(trim(email)) = $1`,
      [email],
    );
    const row = rows[0];
    if (!row || !row.is_active) {
      await writeAudit({
        actorUserId: row?.id || null,
        action: ACTIONS.LOGIN,
        entityId: row?.id || null,
        metadata: { success: false, reason: 'invalid_credentials_or_inactive' },
        req,
      });
      return res.status(401).json({ error: 'Credenciales incorrectas' });
    }

    const ok = await argon2.verify(row.password_hash, password);
    if (!ok) {
      await writeAudit({
        actorUserId: row.id,
        action: ACTIONS.LOGIN,
        entityId: row.id,
        metadata: { success: false, reason: 'bad_password' },
        req,
      });
      return res.status(401).json({ error: 'Credenciales incorrectas' });
    }

    await pool.query('UPDATE users SET last_login_at = now(), updated_at = now() WHERE id = $1', [row.id]);

    const user = {
      id: row.id,
      email: row.email,
      role: row.role,
      password_reset_required: row.password_reset_required,
      session_version: row.session_version,
      last_login_at: new Date().toISOString(),
    };

    await regenerateSession(req, user);

    await writeAudit({
      actorUserId: row.id,
      action: ACTIONS.LOGIN,
      entityId: row.id,
      metadata: { success: true },
      req,
    });

    res.json({
      user: {
        id: user.id,
        email: user.email,
        fullName: row.full_name || '',
        role: user.role,
        passwordResetRequired: user.password_reset_required,
        lastLoginAt: user.last_login_at,
      },
    });
  } catch (e) {
    next(e);
  }
});

router.post('/logout', requireAuth, async (req, res, next) => {
  try {
    // Tienda tablet: only encargado (elevated) or a native admin may sign out.
    if (req.user.role === 'user' && !elevationActive(req.session)) {
      return res.status(403).json({
        error: 'Abre el modo encargado para cerrar la sesión de la tablet.',
      });
    }
    const uid = req.user.id;
    await new Promise((resolve, reject) => {
      req.session.destroy((err) => (err ? reject(err) : resolve()));
    });
    await writeAudit({
      actorUserId: uid,
      action: ACTIONS.LOGOUT,
      entityId: uid,
      metadata: {},
      req,
    });
    res.clearCookie('solana.sid', { path: '/' });
    res.json({ ok: true });
  } catch (e) {
    next(e);
  }
});

async function elevatedPayload(req) {
  if (!req.elevated || !req.session.elevatedAdminId) return null;
  const { rows } = await pool.query(
    `SELECT id, email, full_name AS "fullName", role, is_active AS "isActive"
     FROM users WHERE id = $1`,
    [req.session.elevatedAdminId],
  );
  const admin = rows[0];
  if (!admin || !admin.isActive || admin.role !== 'admin') {
    clearElevation(req.session);
    return null;
  }
  touchElevation(req.session);
  return {
    id: admin.id,
    email: admin.email,
    fullName: admin.fullName || '',
    idleMs: ELEVATION_IDLE_MS,
    elevatedAt: Number(req.session.elevatedAt) || Date.now(),
  };
}

router.get('/me', requireAuth, async (req, res, next) => {
  try {
    const elevated = await elevatedPayload(req);
    res.json({
      user: {
        id: req.user.id,
        email: req.user.email,
        fullName: req.user.fullName ?? '',
        role: req.user.role,
        passwordResetRequired: req.user.passwordResetRequired,
        lastLoginAt: req.user.lastLoginAt,
        elevated,
      },
    });
  } catch (e) {
    next(e);
  }
});

/** Modo encargado: keep the Tienda userId; grant short admin elevation. */
router.post('/elevate', requireAuth, loginRateLimiter, async (req, res, next) => {
  try {
    const email = normalizeEmail(req.body?.email);
    const password = req.body?.password;
    if (!email || !password) {
      return res.status(400).json({ error: 'Email y contraseña son obligatorios' });
    }

    const { rows } = await pool.query(
      `SELECT id, email, full_name, password_hash, role, is_active
       FROM users WHERE lower(trim(email)) = $1`,
      [email],
    );
    const row = rows[0];
    if (!row || !row.is_active || row.role !== 'admin') {
      return res.status(401).json({ error: 'Credenciales de encargado incorrectas' });
    }
    const ok = await argon2.verify(row.password_hash, password);
    if (!ok) {
      return res.status(401).json({ error: 'Credenciales de encargado incorrectas' });
    }

    // Regenerate the session id; keep the Tienda login and attach elevation.
    await regenerateSession(
      req,
      {
        id: req.user.id,
        email: req.user.email,
        role: req.user.role,
        password_reset_required: req.user.passwordResetRequired,
        session_version: req.user.sessionVersion,
      },
      { elevatedAdminId: row.id, elevatedAt: Date.now() },
    );

    await writeAudit({
      actorUserId: row.id,
      action: ACTIONS.LOGIN,
      entityId: row.id,
      metadata: { success: true, mode: 'elevate', elevatedAdminId: row.id, tiendaUserId: req.user.id },
      req,
    });

    res.json({
      user: {
        id: req.user.id,
        email: req.user.email,
        fullName: req.user.fullName ?? '',
        role: req.user.role,
        passwordResetRequired: req.user.passwordResetRequired,
        lastLoginAt: req.user.lastLoginAt,
        elevated: {
          id: row.id,
          email: row.email,
          fullName: row.full_name || '',
          idleMs: ELEVATION_IDLE_MS,
          elevatedAt: Date.now(),
        },
      },
    });
  } catch (e) {
    next(e);
  }
});

router.post('/deelevate', requireAuth, async (req, res, next) => {
  try {
    clearElevation(req.session);
    await new Promise((resolve, reject) => {
      req.session.save((err) => (err ? reject(err) : resolve()));
    });
    res.json({
      user: {
        id: req.user.id,
        email: req.user.email,
        fullName: req.user.fullName ?? '',
        role: req.user.role,
        passwordResetRequired: req.user.passwordResetRequired,
        lastLoginAt: req.user.lastLoginAt,
        elevated: null,
      },
    });
  } catch (e) {
    next(e);
  }
});

router.post('/change-password', requireAuth, async (req, res, next) => {
  try {
    const currentPassword = req.body?.currentPassword;
    const newPassword = req.body?.newPassword;
    const minLen = config.passwordPolicy.minLength;

    const { rows } = await pool.query('SELECT password_hash, password_reset_required FROM users WHERE id = $1', [
      req.user.id,
    ]);
    const row = rows[0];
    if (!row) return res.status(401).json({ error: 'No autenticado' });

    // Forced first-login reset may run without elevation. Otherwise Tienda needs encargado.
    const elevated = elevationActive(req.session);
    if (req.user.role === 'user' && !row.password_reset_required && !elevated) {
      return res.status(403).json({
        error: 'Abre el modo encargado para cambiar la contraseña de la tablet.',
      });
    }

    if (!newPassword || String(newPassword).length < minLen) {
      return res.status(400).json({
        error: `La nueva contraseña debe tener al menos ${minLen} caracteres`,
      });
    }

    if (!row.password_reset_required) {
      if (!currentPassword) {
        return res.status(400).json({ error: 'Indica la contraseña actual' });
      }
      const ok = await argon2.verify(row.password_hash, currentPassword);
      if (!ok) {
        return res.status(401).json({ error: 'Contraseña actual incorrecta' });
      }
    } else {
      if (!currentPassword) {
        return res.status(400).json({ error: 'Indica la contraseña temporal actual' });
      }
      const ok = await argon2.verify(row.password_hash, currentPassword);
      if (!ok) {
        return res.status(401).json({ error: 'Contraseña temporal incorrecta' });
      }
    }

    const hash = await argon2.hash(newPassword, { type: argon2.argon2id });

    // Preserve elevation across password change (Tienda account under encargado).
    const elevationKeep = elevated
      ? {
          elevatedAdminId: req.session.elevatedAdminId,
          elevatedAt: req.session.elevatedAt || Date.now(),
        }
      : {};

    const { rows: up } = await pool.query(
      `UPDATE users SET password_hash = $1, password_reset_required = false,
         session_version = session_version + 1, updated_at = now(), updated_by = $2
       WHERE id = $2
       RETURNING id, email, role, password_reset_required, session_version`,
      [hash, req.user.id],
    );
    const u = up[0];
    await regenerateSession(
      req,
      {
        id: u.id,
        email: u.email,
        role: u.role,
        password_reset_required: u.password_reset_required,
        session_version: u.session_version,
      },
      elevationKeep,
    );

    await writeAudit({
      actorUserId: actorUserId(req),
      action: ACTIONS.PASSWORD_CHANGE,
      entityId: req.user.id,
      metadata: { self: true, elevated: elevated || false },
      req,
    });

    const elevatedOut = elevated ? await elevatedPayload(req) : null;
    res.json({
      user: {
        id: req.user.id,
        email: req.user.email,
        fullName: req.user.fullName ?? '',
        role: req.user.role,
        passwordResetRequired: false,
        elevated: elevatedOut,
      },
    });
  } catch (e) {
    next(e);
  }
});

export default router;
