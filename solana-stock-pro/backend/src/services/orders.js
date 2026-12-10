import { stockStatus } from './stockLevel.js';
import { pool } from '../db.js';
import { getStock, insertMovement, latestRegisteredCte } from './stock.js';

/**
 * Purchase units needed to cover the gap from current stock up to target,
 * rounded up to the supplier purchase multiple.
 */
export function suggestedPurchaseQty(shortfallBase, conversionToBase, purchaseMultiple) {
  const faltante = Number(shortfallBase) || 0;
  if (faltante <= 0) return 0;
  const conv = Math.max(Number.EPSILON, Number(conversionToBase) || 1);
  const mult = Math.max(Number.EPSILON, Number(purchaseMultiple) || 1);
  const uMin = Math.ceil(faltante / conv - 1e-9);
  return Math.ceil(uMin / mult - 1e-9) * mult;
}

export function stockLevel(quantity, minStock) {
  const q = Number(quantity) || 0;
  const min = Number(minStock) || 0;
  if (min > 0 && q <= min * 0.5) return 'critico';
  if (q < min) return 'bajo';
  return 'ok';
}

/** Half-up rounding that does not collapse 1.005 to 1.00. */
function roundHalfUp(n, places) {
  const value = Number(n);
  if (!Number.isFinite(value)) return NaN;
  const shifted = Number(`${value}e${places}`);
  const rounded = Math.round(shifted);
  return Number(`${rounded}e-${places}`);
}

function round3(n) {
  return roundHalfUp(n, 3);
}

function round2(n) {
  return roundHalfUp(n, 2);
}

function mapLine(row) {
  return {
    id: row.id,
    productId: row.product_id,
    productName: row.product_name,
    supplierSku: row.supplier_sku,
    purchaseFormat: row.purchase_format,
    quantity: Number(row.quantity),
    unitPrice: Number(row.unit_price),
    conversionToBase: Number(row.conversion_to_base),
    subtotal: round2(Number(row.quantity) * Number(row.unit_price)),
  };
}

function mapOrder(row, lines) {
  return {
    id: row.id,
    supplierId: row.supplier_id,
    supplierName: row.supplier_name,
    supplierEmail: row.supplier_email ?? null,
    status: row.status,
    notes: row.notes,
    total: Number(row.total),
    sentAt: row.sent_at,
    receivedAt: row.received_at,
    cancelledAt: row.cancelled_at,
    lineCount: lines ? lines.length : Number(row.line_count ?? 0),
    lines: lines || undefined,
  };
}

/**
 * Products below minimum, grouped by preferred supplier. "Registrado" is the latest saved
 * count value per product, whichever count it came from (optional products not counted in
 * the last count keep their older value); `registeredAt` is that count's start.
 */
export async function buildOrderResumen() {
  const { rows: sessions } = await pool.query(
    `SELECT id, closed_at, submitted_at
     FROM count_sessions
     WHERE status = 'cerrado'
     ORDER BY closed_at DESC NULLS LAST, submitted_at DESC NULLS LAST
     LIMIT 1`,
  );

  if (!sessions[0]) {
    return { sessionId: null, closedAt: null, blocks: [] };
  }

  const sessionId = sessions[0].id;
  const closedAt = sessions[0].closed_at || sessions[0].submitted_at || null;

  const { rows } = await pool.query(
    `WITH ${latestRegisteredCte()}
     SELECT latest.product_id,
            latest.counted_qty::float8 AS counted_qty,
            latest.count_started_at AS registered_at,
            p.name AS product_name,
            p.min_stock::float8 AS min_stock,
            u.abrev AS unit_abrev,
            pref.link_id,
            pref.supplier_id,
            pref.supplier_name,
            pref.contact_name,
            pref.phone,
            pref.whatsapp,
            pref.email,
            pref.purchase_format,
            pref.conversion_to_base::float8 AS conversion_to_base,
            pref.purchase_multiple::float8 AS purchase_multiple
     FROM latest
     JOIN products p ON p.id = latest.product_id AND p.is_active = TRUE
     LEFT JOIN units u ON u.id = p.unit_base_id
     LEFT JOIN LATERAL (
       SELECT ps.id AS link_id,
              ps.supplier_id,
              s.name AS supplier_name,
              s.contact_name,
              s.phone,
              s.whatsapp,
              s.email,
              ps.purchase_format,
              ps.conversion_to_base,
              ps.purchase_multiple
       FROM product_suppliers ps
       JOIN suppliers s ON s.id = ps.supplier_id AND s.is_active = TRUE
       WHERE ps.product_id = p.id AND ps.is_preferred = TRUE
       LIMIT 1
     ) pref ON TRUE
     WHERE p.min_stock > 0
       AND latest.counted_qty < p.min_stock
     ORDER BY COALESCE(pref.supplier_name, '') ASC, p.name ASC`,
  );

  const bySupplier = new Map();
  for (const row of rows) {
    const supplierId = row.supplier_id || null;
    const key = supplierId || '__sin_proveedor__';
    if (!bySupplier.has(key)) {
      bySupplier.set(key, {
        supplier: supplierId
          ? {
              id: supplierId,
              name: row.supplier_name,
              contactName: row.contact_name,
              phone: row.phone,
              whatsapp: row.whatsapp,
              email: row.email,
            }
          : {
              id: null,
              name: 'Sin proveedor',
              contactName: null,
              phone: null,
              whatsapp: null,
              email: null,
            },
        lines: [],
      });
    }

    const registrado = Number(row.counted_qty) || 0;
    const minStock = Number(row.min_stock) || 0;
    const shortfallBase = Math.max(0, minStock - registrado);
    const conversion = row.conversion_to_base != null ? Number(row.conversion_to_base) : 1;
    const multiple = row.purchase_multiple != null ? Number(row.purchase_multiple) : 1;
    // faltan = packs to order (kept for email / compat); shortfallBase = gap in count units.
    const faltan = suggestedPurchaseQty(shortfallBase, conversion, multiple);

    bySupplier.get(key).lines.push({
      productId: row.product_id,
      productName: row.product_name,
      unitAbrev: row.unit_abrev,
      registrado,
      registeredAt: row.registered_at,
      minStock,
      // Lines here are En rotura by the SQL filter (counted < minimum), the shared rule.
      status: stockStatus(registrado, minStock),
      shortfallBase,
      faltan,
      purchaseFormat: row.purchase_format || null,
      conversionToBase: row.conversion_to_base != null ? conversion : null,
    });
  }

  // Keep named suppliers first (alpha), "Sin proveedor" last.
  const blocks = [...bySupplier.values()].sort((a, b) => {
    if (a.supplier.id == null) return 1;
    if (b.supplier.id == null) return -1;
    return String(a.supplier.name).localeCompare(String(b.supplier.name), 'es');
  });

  return { sessionId, closedAt, blocks };
}

/**
 * Preferred-supplier blocks with ledger stock and a suggested purchase qty.
 * @deprecated Purchase-order planning; prefer buildOrderResumen for the UI.
 */
export async function buildOrderPlan() {
  const { rows } = await pool.query(
    `SELECT s.id AS supplier_id, s.name AS supplier_name, s.contact_name, s.phone,
            s.email, s.order_notes,
            ps.id AS link_id, ps.supplier_sku, ps.purchase_format,
            ps.price::float8 AS price,
            ps.conversion_to_base::float8 AS conversion_to_base,
            ps.purchase_multiple::float8 AS purchase_multiple,
            p.id AS product_id, p.name AS product_name, p.img_url,
            p.min_stock::float8 AS min_stock,
            u.abrev AS unit_abrev
     FROM product_suppliers ps
     JOIN suppliers s ON s.id = ps.supplier_id AND s.is_active = TRUE
     JOIN products p ON p.id = ps.product_id AND p.is_active = TRUE
     LEFT JOIN units u ON u.id = p.unit_base_id
     WHERE ps.is_preferred = TRUE
     ORDER BY s.name ASC, p.name ASC`,
  );

  const stockRows = await getStock(rows.map((r) => r.product_id));
  const qtyByProduct = Object.fromEntries(stockRows.map((s) => [s.productId, Number(s.quantity)]));

  const bySupplier = new Map();
  for (const row of rows) {
    if (!bySupplier.has(row.supplier_id)) {
      bySupplier.set(row.supplier_id, {
        supplier: {
          id: row.supplier_id,
          name: row.supplier_name,
          contactName: row.contact_name,
          phone: row.phone,
          email: row.email,
          orderNotes: row.order_notes,
        },
        lines: [],
      });
    }
    const quantity = qtyByProduct[row.product_id] ?? 0;
    const minStock = Number(row.min_stock) || 0;
    // Shortfall to minimum (target_stock unused). Never negative.
    const shortfallBase = Math.max(0, minStock - quantity);
    const suggestedQty = suggestedPurchaseQty(
      shortfallBase,
      row.conversion_to_base,
      row.purchase_multiple,
    );
    bySupplier.get(row.supplier_id).lines.push({
      linkId: row.link_id,
      productId: row.product_id,
      productName: row.product_name,
      imgUrl: row.img_url,
      unitAbrev: row.unit_abrev,
      quantity,
      minStock,
      level: stockLevel(quantity, row.min_stock),
      supplierSku: row.supplier_sku,
      purchaseFormat: row.purchase_format,
      price: row.price != null ? Number(row.price) : null, // prices are not used; NULL
      conversionToBase: Number(row.conversion_to_base),
      purchaseMultiple: Number(row.purchase_multiple) || 1,
      shortfallBase,
      suggestedQty,
    });
  }

  return { blocks: [...bySupplier.values()] };
}

async function loadOrder(client, orderId) {
  const db = client || pool;
  const { rows } = await db.query(
    `SELECT o.id, o.supplier_id, o.status, o.notes, o.total, o.sent_at, o.received_at,
            o.cancelled_at, s.name AS supplier_name, s.email AS supplier_email
     FROM purchase_orders o
     JOIN suppliers s ON s.id = o.supplier_id
     WHERE o.id = $1`,
    [orderId],
  );
  if (!rows[0]) return null;
  const { rows: lines } = await db.query(
    `SELECT l.id, l.product_id, p.name AS product_name, l.supplier_sku, l.purchase_format,
            l.quantity, l.unit_price, l.conversion_to_base
     FROM purchase_order_lines l
     JOIN products p ON p.id = l.product_id
     WHERE l.order_id = $1
     ORDER BY p.name ASC`,
    [orderId],
  );
  return mapOrder(rows[0], lines.map(mapLine));
}

export async function listOrders() {
  const { rows } = await pool.query(
    `SELECT o.id, o.supplier_id, o.status, o.notes, o.total, o.sent_at, o.received_at,
            o.cancelled_at, s.name AS supplier_name, s.email AS supplier_email,
            (SELECT COUNT(*)::int FROM purchase_order_lines l WHERE l.order_id = o.id) AS line_count
     FROM purchase_orders o
     JOIN suppliers s ON s.id = o.supplier_id
     ORDER BY o.sent_at DESC
     LIMIT 100`,
  );
  return rows.map((row) => mapOrder(row));
}

export async function getOrder(orderId) {
  return loadOrder(pool, orderId);
}

/**
 * Snapshot preferred-supplier prices and save one sent order.
 * @param {import('pg').PoolClient} client
 */
export async function createOrder(client, { supplierId, notes, lines, createdBy }) {
  if (!supplierId) {
    throw Object.assign(new Error('El proveedor es obligatorio'), { status: 400 });
  }
  if (!Array.isArray(lines) || lines.length === 0) {
    throw Object.assign(new Error('Añade cantidades antes de lanzar el pedido'), { status: 400 });
  }

  const { rows: suppliers } = await client.query(
    `SELECT id, is_active FROM suppliers WHERE id = $1`,
    [supplierId],
  );
  if (!suppliers[0] || !suppliers[0].is_active) {
    throw Object.assign(new Error('Proveedor no válido'), { status: 400 });
  }

  const normalized = [];
  for (const line of lines) {
    const productId = line?.productId;
    const quantity = Number(line?.quantity);
    if (!productId) {
      throw Object.assign(new Error('El producto es obligatorio'), { status: 400 });
    }
    if (!Number.isFinite(quantity) || quantity <= 0) {
      throw Object.assign(new Error('La cantidad del pedido debe ser mayor que 0'), { status: 400 });
    }
    const storedQty = round3(quantity);
    if (!(storedQty > 0)) {
      throw Object.assign(new Error('La cantidad del pedido debe ser mayor que 0'), { status: 400 });
    }
    normalized.push({ productId, quantity: storedQty });
  }

  const productIds = normalized.map((l) => l.productId);
  const { rows: links } = await client.query(
    `SELECT product_id, supplier_sku, purchase_format, price, conversion_to_base
     FROM product_suppliers
     WHERE supplier_id = $1 AND is_preferred = TRUE AND product_id = ANY($2::uuid[])`,
    [supplierId, productIds],
  );
  const linkByProduct = Object.fromEntries(links.map((l) => [l.product_id, l]));

  let total = 0;
  const snapshots = [];
  for (const line of normalized) {
    const link = linkByProduct[line.productId];
    if (!link) {
      throw Object.assign(
        new Error('Solo se puede pedir un producto con ese proveedor como preferido'),
        { status: 400 },
      );
    }
    const price = round2(Number(link.price) || 0);
    const subtotal = round2(line.quantity * price);
    total = round2(total + subtotal);
    snapshots.push({
      productId: line.productId,
      quantity: line.quantity,
      supplierSku: link.supplier_sku,
      purchaseFormat: link.purchase_format,
      unitPrice: price,
      conversionToBase: Number(link.conversion_to_base),
    });
  }

  const { rows: orders } = await client.query(
    `INSERT INTO purchase_orders (supplier_id, status, notes, total, created_by, updated_by)
     VALUES ($1, 'enviado', $2, $3, $4, $4)
     RETURNING id`,
    [supplierId, notes ? String(notes).trim() || null : null, total, createdBy],
  );
  const orderId = orders[0].id;

  for (const line of snapshots) {
    await client.query(
      `INSERT INTO purchase_order_lines (
         order_id, product_id, supplier_sku, purchase_format, quantity, unit_price, conversion_to_base
       ) VALUES ($1, $2, $3, $4, $5, $6, $7)`,
      [
        orderId,
        line.productId,
        line.supplierSku,
        line.purchaseFormat,
        line.quantity,
        line.unitPrice,
        line.conversionToBase,
      ],
    );
  }

  return loadOrder(client, orderId);
}

/**
 * Receive a sent order: one entrada movement per line, in base units.
 */
export async function receiveOrder(orderId, actorUserId) {
  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    const { rows } = await client.query(
      `SELECT id, status FROM purchase_orders WHERE id = $1 FOR UPDATE`,
      [orderId],
    );
    if (!rows[0]) {
      throw Object.assign(new Error('Pedido no encontrado'), { status: 404 });
    }
    if (rows[0].status !== 'enviado') {
      throw Object.assign(new Error('El pedido ya no está pendiente de recepción'), { status: 409 });
    }

    const { rows: lines } = await client.query(
      `SELECT product_id, quantity::float8 AS quantity, conversion_to_base::float8 AS conversion_to_base
       FROM purchase_order_lines WHERE order_id = $1`,
      [orderId],
    );

    const movements = [];
    for (const line of lines) {
      const baseQty = round3(line.quantity * line.conversion_to_base);
      if (!(baseQty > 0)) {
        throw Object.assign(new Error('La cantidad en unidad base no es válida'), { status: 400 });
      }
      const movement = await insertMovement(client, {
        productId: line.product_id,
        quantity: baseQty,
        type: 'entrada',
        reason: 'Recepción de pedido',
        refType: 'purchase_order',
        refId: orderId,
        createdBy: actorUserId,
      });
      movements.push(movement);
    }

    await client.query(
      `UPDATE purchase_orders
       SET status = 'recibido', received_at = now(), updated_at = now(), updated_by = $1
       WHERE id = $2`,
      [actorUserId, orderId],
    );
    await client.query('COMMIT');
    const order = await loadOrder(pool, orderId);
    return { order, movements };
  } catch (e) {
    try {
      await client.query('ROLLBACK');
    } catch {
      /* already aborted */
    }
    throw e;
  } finally {
    client.release();
  }
}

/**
 * Reopen a received order by appending the opposite entrada for each line.
 * The original reception rows stay. Status returns to enviado.
 */
export async function reopenOrder(orderId, actorUserId) {
  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    const { rows } = await client.query(
      `SELECT id, status FROM purchase_orders WHERE id = $1 FOR UPDATE`,
      [orderId],
    );
    if (!rows[0]) {
      throw Object.assign(new Error('Pedido no encontrado'), { status: 404 });
    }
    if (rows[0].status !== 'recibido') {
      throw Object.assign(new Error('Solo se puede reabrir un pedido recibido'), { status: 409 });
    }

    const { rows: lines } = await client.query(
      `SELECT product_id, quantity::float8 AS quantity, conversion_to_base::float8 AS conversion_to_base
       FROM purchase_order_lines WHERE order_id = $1`,
      [orderId],
    );

    const movements = [];
    for (const line of lines) {
      const baseQty = round3(line.quantity * line.conversion_to_base);
      if (!(baseQty > 0)) {
        throw Object.assign(new Error('La cantidad en unidad base no es válida'), { status: 400 });
      }
      const movement = await insertMovement(client, {
        productId: line.product_id,
        quantity: -baseQty,
        type: 'entrada',
        reason: 'Reapertura de pedido',
        refType: 'purchase_order',
        refId: orderId,
        createdBy: actorUserId,
      });
      movements.push(movement);
    }

    await client.query(
      `UPDATE purchase_orders
       SET status = 'enviado', received_at = NULL, updated_at = now(), updated_by = $1
       WHERE id = $2`,
      [actorUserId, orderId],
    );
    await client.query('COMMIT');
    const order = await loadOrder(pool, orderId);
    return { order, movements };
  } catch (e) {
    try {
      await client.query('ROLLBACK');
    } catch {
      /* already aborted */
    }
    throw e;
  } finally {
    client.release();
  }
}

export async function cancelOrder(orderId, actorUserId) {
  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    const { rows } = await client.query(
      `SELECT id, status FROM purchase_orders WHERE id = $1 FOR UPDATE`,
      [orderId],
    );
    if (!rows[0]) {
      throw Object.assign(new Error('Pedido no encontrado'), { status: 404 });
    }
    if (rows[0].status !== 'enviado') {
      throw Object.assign(new Error('Solo se puede cancelar un pedido pendiente'), { status: 409 });
    }
    await client.query(
      `UPDATE purchase_orders
       SET status = 'cancelado', cancelled_at = now(), updated_at = now(), updated_by = $1
       WHERE id = $2`,
      [actorUserId, orderId],
    );
    await client.query('COMMIT');
    return loadOrder(pool, orderId);
  } catch (e) {
    try {
      await client.query('ROLLBACK');
    } catch {
      /* already aborted */
    }
    throw e;
  } finally {
    client.release();
  }
}
