import { Router } from 'express';
import { pool } from '../db.js';
import { requireAuth } from '../middleware/auth.js';

const router = Router();

router.get('/units', requireAuth, async (_req, res, next) => {
  try {
    const { rows } = await pool.query(
      `SELECT id, name, abrev, is_active AS "isActive"
       FROM units WHERE is_active = TRUE
       ORDER BY name ASC`,
    );
    res.json({ units: rows });
  } catch (e) {
    next(e);
  }
});

router.get('/products', requireAuth, async (req, res, next) => {
  try {
    const q = String(req.query.q || '').trim();
    const params = [];
    let sql = `SELECT p.id, p.name, p.unit_base_id AS "unitBaseId", p.img_url AS "imgUrl",
                      u.name AS "unitName", u.abrev AS "unitAbrev"
               FROM products p
               LEFT JOIN units u ON u.id = p.unit_base_id
               WHERE p.is_active = TRUE`;
    if (q) {
      params.push(`%${q}%`);
      sql += ` AND p.name ILIKE $1`;
    }
    sql += ` ORDER BY p.name ASC LIMIT 40`;
    const { rows } = await pool.query(sql, params);
    res.json({ products: rows });
  } catch (e) {
    next(e);
  }
});

export default router;
