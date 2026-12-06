import { Router } from 'express';
import { pool } from '../db.js';
import { requireAuth } from '../middleware/auth.js';
import { actorUserId } from '../middleware/elevation.js';
import { effectiveRole, requireAdmin, ROLES } from '../middleware/roles.js';
import { ACTIONS, writeAudit } from '../services/audit.js';
import { assertAllowedEntityName } from '../services/reservedTestNames.js';

const router = Router();

function mapEmployee(row) {
  return {
    id: row.id,
    name: row.name,
    isActive: row.is_active,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
}

/** Active employees: any signed-in user (Conteo needs the name dropdown). */
router.get('/', requireAuth, async (req, res, next) => {
  try {
    const includeInactive = req.query.inactive === '1' || req.query.inactive === 'true';
    if (includeInactive && effectiveRole(req) !== ROLES.ADMIN) {
      return res.status(403).json({ error: 'Solo un administrador puede ver empleados inactivos' });
    }
    const { rows } = await pool.query(
      `SELECT id, name, is_active, created_at, updated_at
       FROM employees
       WHERE ($1::boolean OR is_active = TRUE)
       ORDER BY lower(trim(name)) ASC`,
      [includeInactive],
    );
    res.json({ employees: rows.map(mapEmployee) });
  } catch (e) {
    next(e);
  }
});

router.post('/', requireAuth, requireAdmin, async (req, res, next) => {
  try {
    const name = String(req.body?.name || '').trim();
    if (!name) {
      return res.status(400).json({ error: 'El nombre es obligatorio' });
    }
    const reserved = assertAllowedEntityName(name);
    if (!reserved.ok) return res.status(reserved.status).json({ error: reserved.error });
    const { rows } = await pool.query(
      `INSERT INTO employees (name, created_by, updated_by)
       VALUES ($1, $2, $2)
       RETURNING id, name, is_active, created_at, updated_at`,
      [name, actorUserId(req)],
    );
    await writeAudit({
      actorUserId: actorUserId(req),
      action: ACTIONS.USER_UPDATED,
      entityType: 'employee',
      entityId: rows[0].id,
      metadata: { created: true, name },
      req,
    });
    res.status(201).json({ employee: mapEmployee(rows[0]) });
  } catch (e) {
    if (e.code === '23505') {
      return res.status(409).json({ error: 'Ya existe un empleado con ese nombre' });
    }
    next(e);
  }
});

router.patch('/:id', requireAuth, requireAdmin, async (req, res, next) => {
  try {
    const { rows: existingRows } = await pool.query(
      `SELECT id, name, is_active FROM employees WHERE id = $1`,
      [req.params.id],
    );
    const existing = existingRows[0];
    if (!existing) return res.status(404).json({ error: 'Empleado no encontrado' });

    const sets = [];
    const vals = [];
    let p = 1;

    if (req.body?.name !== undefined) {
      const name = String(req.body.name || '').trim();
      if (!name) return res.status(400).json({ error: 'El nombre no puede estar vacío' });
      const reserved = assertAllowedEntityName(name);
      if (!reserved.ok) return res.status(reserved.status).json({ error: reserved.error });
      sets.push(`name = $${p++}`);
      vals.push(name);
    }

    if (req.body?.isActive !== undefined) {
      sets.push(`is_active = $${p++}`);
      vals.push(Boolean(req.body.isActive));
    }

    if (sets.length === 0) {
      return res.status(400).json({ error: 'Nada que actualizar' });
    }

    sets.push(`updated_at = now()`);
    sets.push(`updated_by = $${p++}`);
    vals.push(actorUserId(req));
    vals.push(req.params.id);

    const { rows } = await pool.query(
      `UPDATE employees SET ${sets.join(', ')}
       WHERE id = $${p}
       RETURNING id, name, is_active, created_at, updated_at`,
      vals,
    );

    await writeAudit({
      actorUserId: actorUserId(req),
      action: ACTIONS.USER_UPDATED,
      entityType: 'employee',
      entityId: req.params.id,
      metadata: {
        name: req.body?.name !== undefined,
        isActive: req.body?.isActive,
      },
      req,
    });

    res.json({ employee: mapEmployee(rows[0]) });
  } catch (e) {
    if (e.code === '23505') {
      return res.status(409).json({ error: 'Ya existe un empleado con ese nombre' });
    }
    next(e);
  }
});

export default router;
