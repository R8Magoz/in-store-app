import { randomUUID } from 'node:crypto';

/** Every product needs a supplier: a fresh supplier and the one link POST /api/products asks for. */
export async function supplierLinks(pool, name = `Proveedor test ${randomUUID().slice(0, 8)}`) {
  const { rows } = await pool.query(`INSERT INTO suppliers (name) VALUES ($1) RETURNING id`, [name]);
  return [{ supplierId: rows[0].id, conversionToBase: 1, isPreferred: true }];
}
