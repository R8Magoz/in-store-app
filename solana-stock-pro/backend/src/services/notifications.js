export async function noteLowStock(client, productId) {
  const { rows } = await client.query(
    `SELECT p.name, p.min_stock::float8 AS min_stock, COALESCE(ps.quantity, 0)::float8 AS quantity
     FROM products p
     LEFT JOIN product_stock ps ON ps.product_id = p.id
     WHERE p.id = $1`,
    [productId],
  );
  const row = rows[0];
  if (!row) return;
  const qty = Number(row.quantity);
  const min = Number(row.min_stock ?? 0);
  const sinStock = qty <= 0;
  const halfMin = min > 0 && qty < min * 0.5;
  if (!sinStock && !halfMin) return;

  const { rows: existing } = await client.query(
    `SELECT id FROM notifications
     WHERE kind = 'low_stock' AND product_id = $1 AND read_at IS NULL
     LIMIT 1`,
    [productId],
  );
  if (existing[0]) return;

  const title = sinStock ? `${row.name} sin stock` : `${row.name} por debajo de la mitad del mínimo`;
  const body = sinStock
    ? `${row.name} se ha quedado sin stock.`
    : `${row.name} está en ${qty}, por debajo de la mitad de su mínimo (${min}).`;
  await client.query(
    `INSERT INTO notifications (kind, product_id, title, body) VALUES ('low_stock', $1, $2, $3)`,
    [productId, title, body],
  );
}

export async function noteCountClosed(client, sessionId, adjustmentCount) {
  await client.query(
    `INSERT INTO notifications (kind, session_id, title, body)
     VALUES ('count_closed', $1, 'Conteo cerrado', $2)`,
    [sessionId, `Se cerró un conteo con ${adjustmentCount} ajustes de stock.`],
  );
}
