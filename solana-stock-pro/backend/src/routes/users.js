import { Router } from 'express';
import argon2 from 'argon2';
import { config } from '../config.js';
import { pool } from '../db.js';
import { requireAuth } from '../middleware/auth.js';
import {
  ROLES,
  requireAdmin,
  canAssignRole,
  canManageTargetRole,
  effectiveRole,
  isValidRole,
} from '../middleware/roles.js';
import { actorUserId, elevationActive } from '../middleware/elevation.js';
import { ACTIONS, writeAudit } from '../services/audit.js';

/** Admins always need a real password, also in test mode (no 0000 default). */
const ADMIN_MIN_PASSWORD_LENGTH = 10;
const ADMIN_PASSWORD_ERROR = 'Los administradores necesitan una contraseña de al menos 10 caracteres';

function isBlank(v) {
  return v === undefined || v === null || String(v) === '';
}

function isValidAdminPassword(v) {
  return !isBlank(v) && String(v).length >= ADMIN_MIN_PASSWORD_LENGTH;
}

const router = Router();

function normalizeEmail(email) {
  return String(email || '').trim().toLowerCase();
}

async function getUserById(id) {
  const { rows } = await pool.query(
    `SELECT id, email, full_name AS "fullName", role, password_reset_required AS "passwordResetRequired",
            is_active AS "isActive", receives_alerts AS "receivesAlerts",
            last_login_at AS "lastLoginAt",
            created_at AS "createdAt", created_by AS "createdBy"
     FROM users WHERE id = $1`,
    [id],
  );
  return rows[0] || null;
}

async function countOtherActiveAdmins(excludeId) {
  const { rows } = await pool.query(
    `SELECT COUNT(*)::int AS n FROM users
     WHERE role = $1 AND is_active = true AND id <> $2`,
    [ROLES.ADMIN, excludeId],
  );
  return rows[0]?.n ?? 0;
}

router.use(requireAuth, requireAdmin);

router.get('/', async (req, res, next) => {
  try {
    const { rows } = await pool.query(
      `SELECT id, email, full_name AS "fullName", role,
              password_reset_required AS "passwordResetRequired",
              is_active AS "isActive",
              receives_alerts AS "receivesAlerts",
              last_login_at AS "lastLoginAt",
              created_at AS "createdAt",
              created_by AS "createdBy"
       FROM users
       ORDER BY created_at ASC`,
    );
    const list = rows.map((u) => ({
      ...u,
      hasChangedInitialPassword: !u.passwordResetRequired,
    }));
    res.json({ users: list });
  } catch (e) {
    next(e);
  }
});

router.post('/', async (req, res, next) => {
  try {
    const fullName = String(req.body?.fullName ?? '').trim();
    const email = normalizeEmail(req.body?.email);
    const role = req.body?.role;
    let password = req.body?.password;
    // Always forced: the first login must set a new password (test default included).
    const passwordResetRequired = true;
    const usedTestDefault = role === 'user' && config.authTestMode && isBlank(password);
    if (usedTestDefault) {
      password = config.passwordPolicy.defaultPassword;
    }

    if (!fullName) {
      return res.status(400).json({ error: 'El nombre es obligatorio' });
    }
    if (role === 'admin' && !isValidAdminPassword(password)) {
      return res.status(400).json({ error: ADMIN_PASSWORD_ERROR });
    }
    if (!email || !password || !role) {
      return res.status(400).json({ error: 'Email, contraseña temporal y rol son obligatorios' });
    }
    const minLen = config.passwordPolicy.minLength;
    if (String(password).length < minLen) {
      return res.status(400).json({
        error: `La contraseña temporal debe tener al menos ${minLen} caracteres`,
      });
    }
    if (!isValidRole(role) || !canAssignRole(effectiveRole(req), role)) {
      return res.status(403).json({ error: 'No puedes asignar ese rol' });
    }

    const hash = await argon2.hash(password, { type: argon2.argon2id });

    const { rows } = await pool.query(
      `INSERT INTO users (full_name, email, password_hash, role, password_reset_required, is_active, receives_alerts, created_by, updated_by)
       VALUES ($1, $2, $3, $4, $5, true, TRUE, $6, $6)
       RETURNING id, full_name AS "fullName", email, role, password_reset_required AS "passwordResetRequired",
                 is_active AS "isActive", receives_alerts AS "receivesAlerts", created_at AS "createdAt"`,
      [fullName, email, hash, role, passwordResetRequired, actorUserId(req)],
    );

    const created = rows[0];
    await writeAudit({
      actorUserId: actorUserId(req),
      action: ACTIONS.USER_CREATED,
      entityId: created.id,
      metadata: {
        email: created.email,
        role: created.role,
        fullName: created.fullName,
        ...(usedTestDefault ? { testMode: true } : {}),
      },
      req,
    });

    res.status(201).json({
      user: {
        ...created,
        hasChangedInitialPassword: !created.passwordResetRequired,
      },
    });
  } catch (e) {
    if (e.code === '23505') {
      return res.status(409).json({ error: 'Ya existe un usuario con ese email' });
    }
    next(e);
  }
});

router.patch('/:id', async (req, res, next) => {
  try {
    const targetId = req.params.id;
    const target = await getUserById(targetId);
    if (!target) {
      return res.status(404).json({ error: 'Usuario no encontrado' });
    }

    if (!canManageTargetRole(effectiveRole(req), target.role)) {
      return res.status(403).json({ error: 'No puedes modificar este usuario' });
    }

    const {
      role: newRole,
      isActive,
      fullName: bodyFullName,
      email: bodyEmail,
      receivesAlerts,
    } = req.body || {};
    const sets = [];
    const vals = [];
    let p = 1;

    const resultingRole = newRole !== undefined ? newRole : target.role;
    const resultingActive = isActive !== undefined ? Boolean(isActive) : target.isActive;
    const wasActiveAdmin = target.role === ROLES.ADMIN && target.isActive;
    const remainsActiveAdmin = resultingRole === ROLES.ADMIN && resultingActive;
    const self = targetId === req.user.id;
    const demoting = newRole !== undefined && target.role === ROLES.ADMIN && newRole !== ROLES.ADMIN;
    const deactivating = isActive !== undefined && isActive === false && target.isActive;

    // Elevated on the Tienda tablet: do not change the shared account's role/active from here.
    if (elevationActive(req.session) && self && (newRole !== undefined || isActive !== undefined)) {
      return res.status(403).json({
        error: 'Gestiona la cuenta Tienda desde una sesión de administrador.',
      });
    }

    if (wasActiveAdmin && !remainsActiveAdmin) {
      const others = await countOtherActiveAdmins(targetId);
      if (others < 1) {
        return res.status(409).json({
          error: 'Debe quedar al menos un administrador activo',
        });
      }
    }

    if (self && (demoting || deactivating)) {
      return res.status(409).json({
        error: 'No puedes desactivarte ni degradar tu propio rol de administrador',
      });
    }

    if (bodyFullName !== undefined) {
      const fn = String(bodyFullName).trim();
      if (!fn) {
        return res.status(400).json({ error: 'El nombre no puede estar vacío' });
      }
      sets.push(`full_name = $${p++}`);
      vals.push(fn);
    }

    if (bodyEmail !== undefined) {
      const nextEmail = normalizeEmail(bodyEmail);
      if (!nextEmail) {
        return res.status(400).json({ error: 'Email inválido' });
      }
      if (nextEmail !== target.email) {
        const clash = await pool.query(
          `SELECT id FROM users WHERE lower(trim(email)) = $1 AND id <> $2`,
          [nextEmail, targetId],
        );
        if (clash.rowCount > 0) {
          return res.status(409).json({ error: 'Ya existe otro usuario con ese email' });
        }
        sets.push(`email = $${p++}`);
        vals.push(nextEmail);
      }
    }

    if (newRole !== undefined) {
      if (!isValidRole(newRole) || !canAssignRole(effectiveRole(req), newRole)) {
        return res.status(403).json({ error: 'No puedes asignar ese rol' });
      }
      sets.push(`role = $${p++}`);
      vals.push(newRole);
    }

    if (isActive !== undefined) {
      sets.push(`is_active = $${p++}`);
      vals.push(Boolean(isActive));
    }

    if (receivesAlerts !== undefined) {
      sets.push(`receives_alerts = $${p++}`);
      vals.push(Boolean(receivesAlerts));
    }

    if (sets.length === 0) {
      return res.status(400).json({ error: 'Nada que actualizar' });
    }

    sets.push('session_version = session_version + 1');
    sets.push('updated_at = now()');
    sets.push(`updated_by = $${p++}`);
    vals.push(actorUserId(req));
    vals.push(targetId);
    const sql = `UPDATE users SET ${sets.join(', ')} WHERE id = $${p} RETURNING id, full_name AS "fullName", email, role,
      password_reset_required AS "passwordResetRequired", is_active AS "isActive",
      receives_alerts AS "receivesAlerts",
      session_version AS "sessionVersion"`;

    const { rows } = await pool.query(sql, vals);
    const updated = rows[0];

    if (bodyFullName !== undefined || bodyEmail !== undefined) {
      await writeAudit({
        actorUserId: actorUserId(req),
        action: ACTIONS.USER_UPDATED,
        entityId: targetId,
        metadata: {
          fullName: bodyFullName !== undefined,
          email: bodyEmail !== undefined && normalizeEmail(bodyEmail) !== target.email,
        },
        req,
      });
    }

    if (newRole !== undefined && newRole !== target.role) {
      await writeAudit({
        actorUserId: actorUserId(req),
        action: ACTIONS.ROLE_CHANGE,
        entityId: targetId,
        metadata: { from: target.role, to: newRole },
        req,
      });
    }

    if (isActive !== undefined && Boolean(isActive) !== target.isActive) {
      await writeAudit({
        actorUserId: actorUserId(req),
        action: isActive ? ACTIONS.USER_ACTIVATED : ACTIONS.USER_DEACTIVATED,
        entityId: targetId,
        metadata: { email: target.email },
        req,
      });
    }

    const roleChangedForActor = targetId === req.user.id && newRole !== undefined && newRole !== target.role;
    if (roleChangedForActor) {
      await new Promise((resolve, reject) => {
        req.session.regenerate((err) => {
          if (err) return reject(err);
          req.session.userId = req.user.id;
          req.session.email = updated.email;
          req.session.role = updated.role;
          req.session.passwordResetRequired = updated.passwordResetRequired;
          req.session.sessionVersion = updated.sessionVersion;
          req.session.save((e2) => (e2 ? reject(e2) : resolve()));
        });
      });
    }

    res.json({
      user: {
        ...updated,
        hasChangedInitialPassword: !updated.passwordResetRequired,
      },
    });
  } catch (e) {
    next(e);
  }
});

router.post('/:id/reset-password', async (req, res, next) => {
  try {
    const targetId = req.params.id;
    let newPassword = req.body?.newPassword;
    // Always forced: the next login must set a new password (test default included).
    const passwordResetRequired = true;

    const target = await getUserById(targetId);
    if (!target) {
      return res.status(404).json({ error: 'Usuario no encontrado' });
    }

    const usedTestDefault = target.role === 'user' && config.authTestMode && isBlank(newPassword);
    if (usedTestDefault) {
      newPassword = config.passwordPolicy.defaultPassword;
    }
    if (target.role === 'admin' && !isValidAdminPassword(newPassword)) {
      return res.status(400).json({ error: ADMIN_PASSWORD_ERROR });
    }

    const minLen = config.passwordPolicy.minLength;
    if (!newPassword || String(newPassword).length < minLen) {
      return res.status(400).json({
        error: `La nueva contraseña temporal debe tener al menos ${minLen} caracteres`,
      });
    }

    if (!canManageTargetRole(effectiveRole(req), target.role)) {
      return res.status(403).json({ error: 'No puedes restablecer la contraseña de este usuario' });
    }

    if (elevationActive(req.session) && targetId === req.user.id) {
      return res.status(403).json({
        error: 'Gestiona la cuenta Tienda desde una sesión de administrador.',
      });
    }

    const hash = await argon2.hash(newPassword, { type: argon2.argon2id });

    const { rows: rp } = await pool.query(
      `UPDATE users SET password_hash = $1, password_reset_required = $2,
         session_version = session_version + 1, updated_at = now(), updated_by = $3 WHERE id = $4
       RETURNING session_version AS "sessionVersion"`,
      [hash, passwordResetRequired, actorUserId(req), targetId],
    );
    const newSv = rp[0]?.sessionVersion;

    await writeAudit({
      actorUserId: actorUserId(req),
      action: ACTIONS.PASSWORD_RESET,
      entityId: targetId,
      metadata: {
        email: target.email,
        ...(usedTestDefault ? { testMode: true } : {}),
      },
      req,
    });

    if (targetId === req.user.id && newSv !== undefined) {
      await new Promise((resolve, reject) => {
        req.session.regenerate((err) => {
          if (err) return reject(err);
          req.session.userId = req.user.id;
          req.session.email = req.user.email;
          req.session.role = req.user.role;
          req.session.passwordResetRequired = passwordResetRequired;
          req.session.sessionVersion = newSv;
          req.session.save((e2) => (e2 ? reject(e2) : resolve()));
        });
      });
    }

    res.json({ ok: true });
  } catch (e) {
    next(e);
  }
});

export default router;
