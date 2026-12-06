import { describe, expect, it } from 'vitest';
import request from 'supertest';
import { createApp } from '../src/app.js';
import { pool } from '../src/db.js';
import { getStock, insertMovement } from '../src/services/stock.js';
import { suggestedPurchaseQty } from '../src/services/orders.js';
import { insertUser } from './helpers/users.js';

const app = createApp();

async function loginAs(role, email) {
  await insertUser(pool, {
    email,
    password: 'ValidPass12',
    role,
    passwordResetRequired: false,
  });
  const agent = request.agent(app);
  const login = await agent.post('/api/auth/login').send({
    email,
    password: 'ValidPass12',
  });
  expect(login.status).toBe(200);
  return agent;
}

async function seedCatalog() {
  const unit = await pool.query(
    `INSERT INTO units (name, abrev) VALUES ('Kilos pedido', 'kg') RETURNING id`,
  );
  const supplier = await pool.query(
    `INSERT INTO suppliers (name, email, contact_name, is_active)
     VALUES ('Harinas Norte', 'pedidos@harinas.test', 'Ana', TRUE) RETURNING id`,
  );
  const product = await pool.query(
    `INSERT INTO products (name, unit_base_id, min_stock, target_stock)
     VALUES ('Harina de fuerza', $1, 10, 25) RETURNING id`,
    [unit.rows[0].id],
  );
  await pool.query(
    `INSERT INTO product_suppliers (
       product_id, supplier_id, purchase_format, conversion_to_base, price,
       purchase_multiple, is_preferred, supplier_sku
     ) VALUES ($1, $2, 'Saco 5 kg', 5, 12.5, 1, TRUE, 'HF-5')`,
    [product.rows[0].id, supplier.rows[0].id],
  );
  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    await insertMovement(client, {
      productId: product.rows[0].id,
      quantity: 4,
      type: 'inicial',
      reason: 'inicio',
    });
    await client.query('COMMIT');
  } finally {
    client.release();
  }
  return { productId: product.rows[0].id, supplierId: supplier.rows[0].id };
}

describe('purchase orders', () => {
  it('suggests purchase units from the ledger gap', () => {
    expect(suggestedPurchaseQty(21, 5, 1)).toBe(5);
    expect(suggestedPurchaseQty(0, 5, 1)).toBe(0);
    expect(suggestedPurchaseQty(10, 6, 2)).toBe(2);
  });

  it('refuses the shop role', async () => {
    const user = await loginAs('user', 'user-orders@example.com');
    const res = await user.get('/api/orders/plan');
    expect(res.status).toBe(403);
  });

  it('plans from ledger stock, saves an order, and receives it as entrada', async () => {
    const admin = await loginAs('admin', 'admin-orders@example.com');
    const { productId, supplierId } = await seedCatalog();

    const plan = await admin.get('/api/orders/plan');
    expect(plan.status).toBe(200);
    const block = plan.body.blocks.find((b) => b.supplier.id === supplierId);
    expect(block).toBeTruthy();
    const line = block.lines.find((l) => l.productId === productId);
    expect(line.quantity).toBe(4);
    expect(line.level).toBe('critico');
    // Shortfall to minimum 10 − 4 = 6 → ceil to pack of 5 kg = 2
    expect(line.suggestedQty).toBe(2);
    expect(line.targetStock).toBeUndefined();

    const created = await admin.post('/api/orders').send({
      supplierId,
      lines: [{ productId, quantity: 2 }],
    });
    expect(created.status).toBe(201);
    expect(created.body.order.status).toBe('enviado');
    expect(created.body.order.total).toBe(25);
    expect(created.body.order.lines[0].unitPrice).toBe(12.5);
    expect(created.body.order.lines[0].conversionToBase).toBe(5);

    const received = await admin.post(`/api/orders/${created.body.order.id}/receive`).send({});
    expect(received.status).toBe(200);
    expect(received.body.order.status).toBe('recibido');
    expect(received.body.movements).toHaveLength(1);
    expect(received.body.movements[0].quantity).toBe(10);
    expect(received.body.movements[0].type).toBe('entrada');

    const stock = await getStock([productId]);
    expect(stock[0].quantity).toBe(14);

    const again = await admin.post(`/api/orders/${created.body.order.id}/receive`).send({});
    expect(again.status).toBe(409);
    const stockAfter = await getStock([productId]);
    expect(stockAfter[0].quantity).toBe(14);

    const reopened = await admin.post(`/api/orders/${created.body.order.id}/reopen`).send({});
    expect(reopened.status).toBe(200);
    expect(reopened.body.order.status).toBe('enviado');
    expect(reopened.body.movements).toHaveLength(1);
    expect(reopened.body.movements[0].quantity).toBe(-10);
    expect(reopened.body.movements[0].type).toBe('entrada');
    const stockReopened = await getStock([productId]);
    expect(stockReopened[0].quantity).toBe(4);
    const movements = await pool.query(
      `SELECT COUNT(*)::int AS n FROM stock_movements WHERE ref_id = $1`,
      [created.body.order.id],
    );
    expect(movements.rows[0].n).toBe(2);
  });

  it('rounds quantity to the stored precision before the total', async () => {
    const admin = await loginAs('admin', 'admin-round-order@example.com');
    const { productId, supplierId } = await seedCatalog();
    await pool.query('UPDATE product_suppliers SET price = 100 WHERE product_id = $1', [productId]);
    const created = await admin.post('/api/orders').send({
      supplierId,
      lines: [{ productId, quantity: 1.0006 }],
    });
    expect(created.status).toBe(201);
    expect(created.body.order.lines[0].quantity).toBe(1.001);
    expect(created.body.order.lines[0].subtotal).toBe(100.1);
    expect(created.body.order.total).toBe(100.1);

    await pool.query('UPDATE product_suppliers SET price = 1 WHERE product_id = $1', [productId]);
    const half = await admin.post('/api/orders').send({
      supplierId,
      lines: [{ productId, quantity: 1.005 }],
    });
    expect(half.status).toBe(201);
    expect(half.body.order.lines[0].subtotal).toBe(1.01);
    expect(half.body.order.total).toBe(1.01);
  });

  it('cancel does not change stock', async () => {
    const admin = await loginAs('admin', 'admin-cancel-order@example.com');
    const { productId, supplierId } = await seedCatalog();
    const created = await admin.post('/api/orders').send({
      supplierId,
      lines: [{ productId, quantity: 1 }],
    });
    expect(created.status).toBe(201);
    const cancelled = await admin.post(`/api/orders/${created.body.order.id}/cancel`).send({});
    expect(cancelled.status).toBe(200);
    expect(cancelled.body.order.status).toBe('cancelado');
    const stock = await getStock([productId]);
    expect(stock[0].quantity).toBe(4);
    const receive = await admin.post(`/api/orders/${created.body.order.id}/receive`).send({});
    expect(receive.status).toBe(409);
  });
});
