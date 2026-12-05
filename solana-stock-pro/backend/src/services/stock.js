import { pool } from '../db.js';
import { noteCountClosed, noteLowStock } from './notifications.js';

const MOVEMENT_TYPES = new Set([
  'inicial',
  'conteo_ajuste',
  'merma',
  'entrada',
  'salida_manual',
  'consumo_receta',
]);

export { MOVEMENT_TYPES };

/**
 * Read derived stock from product_stock view — the only stock read path.
 * @param {string[]=} productIds
 * @param {import('pg').Pool|import('pg').PoolClient=} client
 */
export async function getStock(productIds, client = pool) {
  if (Array.isArray(productIds) && productIds.length === 0) return [];
  if (Array.isArray(productIds) && productIds.length > 0) {
    const { rows } = await client.query(
      `SELECT product_id AS "productId",
              quantity::float8 AS quantity,
              last_movement_at AS "lastMovementAt"
       FROM product_stock
       WHERE product_id = ANY($1::uuid[])`,
      [productIds],
    );
    return rows;
  }
  const { rows } = await client.query(
    `SELECT product_id AS "productId",
            quantity::float8 AS quantity,
            last_movement_at AS "lastMovementAt"
     FROM product_stock`,
  );
  return rows;
}

/**
 * Append a stock movement. Never updates/deletes existing rows.
 * @param {import('pg').PoolClient} client
 */
export async function insertMovement(
  client,
  {
    productId,
    quantity,
    type,
    reason = null,
    refType = null,
    refId = null,
    occurredAt = null,
    createdBy = null,
  },
) {
  if (!productId) {
    throw Object.assign(new Error('El producto es obligatorio'), { status: 400 });
  }
  if (!MOVEMENT_TYPES.has(type)) {
    throw Object.assign(new Error('Tipo de movimiento no válido'), { status: 400 });
  }
  const qty = Number(quantity);
  if (!Number.isFinite(qty) || qty === 0) {
    throw Object.assign(new Error('La cantidad del movimiento no puede ser cero'), { status: 400 });
  }

  const { rows } = await client.query(
    `INSERT INTO stock_movements (
       product_id, quantity, type, reason, ref_type, ref_id, occurred_at, created_by
     ) VALUES ($1, $2, $3, $4, $5, $6, COALESCE($7::timestamptz, now()), $8)
     RETURNING id, product_id AS "productId", quantity::float8 AS quantity, type,
               reason, ref_type AS "refType", ref_id AS "refId",
               occurred_at AS "occurredAt", created_at AS "createdAt"`,
    [productId, qty, type, reason, refType, refId, occurredAt, createdBy],
  );
  await noteLowStock(client, productId);
  return rows[0];
}

function stockStatus(quantity, minStock, targetStock) {
  const q = Number(quantity) || 0;
  const min = Number(minStock) || 0;
  const target = Number(targetStock) || 0;
  if (q <= 0) return 'sin_stock';
  if (q < min) return 'bajo_minimo';
  if (target > 0 && q > target) return 'sobre_objetivo';
  return 'ok';
}

/**
 * List active products with derived stock and badge status.
 */
export async function listStockProducts({ q = '', familyId = null } = {}) {
  const params = [];
  let sql = `SELECT p.id, p.name, p.family_id AS "familyId", f.name AS "familyName",
                    f.color_token AS "familyColorToken",
                    p.unit_base_id AS "unitBaseId", u.name AS "unitName", u.abrev AS "unitAbrev",
                    p.min_stock::float8 AS "minStock", p.target_stock::float8 AS "targetStock",
                    p.img_url AS "imgUrl",
                    p.count_frequency AS "countFrequency",
                    COALESCE(ps.quantity, 0)::float8 AS quantity,
                    lastc.counted_qty AS "lastCountedQty",
                    ps.last_movement_at AS "lastMovementAt",
                    pref.purchase_format AS "preferredPurchaseFormat",
                    pref.supplier_id AS "preferredSupplierId",
                    pref.supplier_name AS "preferredSupplierName"
             FROM products p
             LEFT JOIN families f ON f.id = p.family_id
             LEFT JOIN units u ON u.id = p.unit_base_id
             LEFT JOIN product_stock ps ON ps.product_id = p.id
             LEFT JOIN LATERAL (
               SELECT ps2.purchase_format, ps2.supplier_id, s.name AS supplier_name
               FROM product_suppliers ps2
               JOIN suppliers s ON s.id = ps2.supplier_id
               WHERE ps2.product_id = p.id AND ps2.is_preferred = TRUE
               LIMIT 1
             ) pref ON TRUE
             LEFT JOIN LATERAL (
               SELECT cl.counted_qty::float8 AS counted_qty
               FROM count_lines cl
               JOIN count_sessions cs ON cs.id = cl.session_id
               WHERE cl.product_id = p.id AND cs.status = 'cerrado' AND cl.reviewed = TRUE
               ORDER BY cs.closed_at DESC NULLS LAST
               LIMIT 1
             ) lastc ON TRUE
             WHERE p.is_active = TRUE`;
  if (q) {
    params.push(`%${q}%`);
    sql += ` AND p.name ILIKE $${params.length}`;
  }
  if (familyId) {
    params.push(familyId);
    sql += ` AND p.family_id = $${params.length}`;
  }
  sql += ` ORDER BY f.sort_order ASC NULLS LAST, p.name ASC`;
  const { rows } = await pool.query(sql, params);
  return rows.map((r) => ({
    ...r,
    status: stockStatus(r.quantity, r.minStock, r.targetStock),
  }));
}

/**
 * Close an open count session: FOR UPDATE, compute diffs vs current stock, append conteo_ajuste.
 */
export async function closeCountSession(sessionId, actorUserId, options = {}) {
  const frequency = options.frequency === 'daily' || options.frequency === 'weekly' ? options.frequency : 'all';
  const allowPartial = options.allowPartial === true;
  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    const { rows: sessions } = await client.query(
      `SELECT id, status FROM count_sessions WHERE id = $1 FOR UPDATE`,
      [sessionId],
    );
    if (!sessions[0]) {
      throw Object.assign(new Error('Sesión de conteo no encontrada'), { status: 404 });
    }
    if (sessions[0].status !== 'abierto') {
      throw Object.assign(new Error('La sesión de conteo ya no está abierta'), { status: 409 });
    }

    if (!allowPartial) {
      const params = [sessionId];
      let freqSql = '';
      if (frequency !== 'all') {
        params.push(frequency);
        freqSql = ` AND p.count_frequency = $${params.length}`;
      }
      const { rows: pending } = await client.query(
        `SELECT p.id
         FROM products p
         WHERE p.is_active = TRUE${freqSql}
           AND NOT EXISTS (
             SELECT 1 FROM count_lines cl
             WHERE cl.session_id = $1 AND cl.product_id = p.id AND cl.reviewed = TRUE
           )
         LIMIT 1`,
        params,
      );
      if (pending.length > 0) {
        throw Object.assign(new Error('Faltan productos por revisar y confirmar'), { status: 400 });
      }
    }

    const { rows: lines } = await client.query(
      `SELECT cl.product_id, cl.counted_qty::float8 AS counted_qty
       FROM count_lines cl
       WHERE cl.session_id = $1 AND cl.reviewed = TRUE`,
      [sessionId],
    );

    const movements = [];
    for (const line of lines) {
      const stockRows = await getStock([line.product_id], client);
      const current = Number(stockRows[0]?.quantity ?? 0);
      await client.query(
        `UPDATE count_lines SET expected_qty = $1 WHERE session_id = $2 AND product_id = $3`,
        [current, sessionId, line.product_id],
      );
      const counted = Number(line.counted_qty);
      const diff = counted - current;
      if (diff === 0) continue;
      const mov = await insertMovement(client, {
        productId: line.product_id,
        quantity: diff,
        type: 'conteo_ajuste',
        reason: 'Ajuste por cierre de conteo',
        refType: 'count_session',
        refId: sessionId,
        createdBy: actorUserId,
      });
      movements.push(mov);
    }

    await client.query(
      `UPDATE count_sessions
       SET status = 'cerrado', closed_by = $1, closed_at = now()
       WHERE id = $2`,
      [actorUserId, sessionId],
    );
    await noteCountClosed(client, sessionId, movements.length);

    await client.query('COMMIT');
    return { sessionId, movements };
  } catch (e) {
    await client.query('ROLLBACK');
    throw e;
  } finally {
    client.release();
  }
}

export async function cancelCountSession(sessionId, actorUserId) {
  const { rows } = await pool.query(
    `UPDATE count_sessions
     SET status = 'cancelado', closed_by = $1, closed_at = now()
     WHERE id = $2 AND status = 'abierto'
     RETURNING id, status`,
    [actorUserId, sessionId],
  );
  if (!rows[0]) {
    throw Object.assign(new Error('Sesión de conteo no encontrada o ya cerrada'), { status: 409 });
  }
  return rows[0];
}
