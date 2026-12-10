import { describe, expect, it } from 'vitest';
import request from 'supertest';
import { createApp } from '../src/app.js';
import { pool } from '../src/db.js';
import { insertMovement } from '../src/services/stock.js';
import { suggestedPurchaseQty } from '../src/services/orders.js';
import { insertUser } from './helpers/users.js';

const app = createApp();

async function loginAs(role, email) {
  const user = await insertUser(pool, {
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
  return { agent, userId: user.id };
}

async function seedCatalog() {
  const unit = await pool.query(
    `INSERT INTO units (name, abrev) VALUES ('Kilos pedido', 'kg') RETURNING id`,
  );
  const supplier = await pool.query(
    `INSERT INTO suppliers (name, email, contact_name, phone, whatsapp, is_active)
     VALUES ('Harinas Norte', 'pedidos@harinas.test', 'Ana', '+34600111222', '+34600111222', TRUE)
     RETURNING id`,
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

async function closeCountWithQty(adminUserId, productId, countedQty) {
  const session = await pool.query(
    `INSERT INTO count_sessions (started_by, status, closed_by, closed_at, submitted_at)
     VALUES ($1, 'cerrado', $1, now(), now())
     RETURNING id, closed_at`,
    [adminUserId],
  );
  await pool.query(
    `INSERT INTO count_lines (
       session_id, product_id, counted_qty, counted_by, reviewed, reviewed_at
     ) VALUES ($1, $2, $3, $4, TRUE, now())`,
    [session.rows[0].id, productId, countedQty, adminUserId],
  );
  return session.rows[0];
}

describe('purchase orders', () => {
  it('suggests purchase units from the ledger gap', () => {
    expect(suggestedPurchaseQty(21, 5, 1)).toBe(5);
    expect(suggestedPurchaseQty(0, 5, 1)).toBe(0);
    expect(suggestedPurchaseQty(10, 6, 2)).toBe(2);
  });

  it('refuses the shop role', async () => {
    const { agent: user } = await loginAs('user', 'user-orders@example.com');
    const res = await user.get('/api/orders/resumen');
    expect(res.status).toBe(403);
  });

  it('builds resumen from the latest closed count below-min lines', async () => {
    const { agent: admin, userId } = await loginAs('admin', 'admin-resumen@example.com');
    const { productId, supplierId } = await seedCatalog();

    await closeCountWithQty(userId, productId, 4);

    const resumen = await admin.get('/api/orders/resumen');
    expect(resumen.status).toBe(200);
    expect(resumen.body.closedAt).toBeTruthy();
    const block = resumen.body.blocks.find((b) => b.supplier.id === supplierId);
    expect(block).toBeTruthy();
    const line = block.lines.find((l) => l.productId === productId);
    expect(line.registrado).toBe(4);
    expect(line.minStock).toBe(10);
    expect(line.shortfallBase).toBe(6);
    // Shortfall 6 → ceil to pack of 5 kg = 2
    expect(line.faltan).toBe(2);
    expect(line.conversionToBase).toBe(5);
    expect(line.purchaseFormat).toBe('Saco 5 kg');
    expect(line.price).toBeUndefined();
    expect(line.supplierSku).toBeUndefined();
  });

  it('returns empty resumen when nothing is below min', async () => {
    const { agent: admin, userId } = await loginAs('admin', 'admin-resumen-empty@example.com');
    const { productId } = await seedCatalog();
    await closeCountWithQty(userId, productId, 12);

    const resumen = await admin.get('/api/orders/resumen');
    expect(resumen.status).toBe(200);
    expect(resumen.body.blocks).toEqual([]);
    expect(resumen.body.closedAt).toBeTruthy();
  });

  it('keeps GET plan temporarily and disables mutating endpoints with 410', async () => {
    const { agent: admin } = await loginAs('admin', 'admin-orders-gone@example.com');
    const { productId, supplierId } = await seedCatalog();

    const plan = await admin.get('/api/orders/plan');
    expect(plan.status).toBe(200);
    expect(Array.isArray(plan.body.blocks)).toBe(true);

    const created = await admin.post('/api/orders').send({
      supplierId,
      lines: [{ productId, quantity: 2 }],
    });
    expect(created.status).toBe(410);
    expect(created.body.error).toMatch(/deshabilitados/i);

    const fakeId = '00000000-0000-4000-8000-000000000001';
    for (const path of [
      `/api/orders/${fakeId}/receive`,
      `/api/orders/${fakeId}/reopen`,
      `/api/orders/${fakeId}/cancel`,
    ]) {
      const res = await admin.post(path).send({});
      expect(res.status).toBe(410);
    }
  });

  it('groups products without preferred supplier under Sin proveedor', async () => {
    const { agent: admin, userId } = await loginAs('admin', 'admin-sin-prov@example.com');
    const unit = await pool.query(
      `INSERT INTO units (name, abrev) VALUES ('Unidades sin', 'ud') RETURNING id`,
    );
    const product = await pool.query(
      `INSERT INTO products (name, unit_base_id, min_stock)
       VALUES ('Sin preferido', $1, 5) RETURNING id`,
      [unit.rows[0].id],
    );
    await closeCountWithQty(userId, product.rows[0].id, 1);

    const resumen = await admin.get('/api/orders/resumen');
    expect(resumen.status).toBe(200);
    const block = resumen.body.blocks.find((b) => b.supplier.id == null);
    expect(block).toBeTruthy();
    expect(block.supplier.name).toBe('Sin proveedor');
    expect(block.lines[0].faltan).toBe(4);
  });
});
