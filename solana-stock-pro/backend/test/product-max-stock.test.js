import { describe, expect, it } from 'vitest';
import request from 'supertest';
import { createApp } from '../src/app.js';
import { pool } from '../src/db.js';
import { stockStatus } from '../src/services/stockLevel.js';
import { insertUser } from './helpers/users.js';
import { supplierLinks } from './helpers/supplier.js';

const app = createApp();

async function agentFor(role, email) {
  await insertUser(pool, { email, password: 'ValidPass12', role, passwordResetRequired: false });
  const agent = request.agent(app);
  const login = await agent.post('/api/auth/login').send({ email, password: 'ValidPass12' });
  expect(login.status).toBe(200);
  return agent;
}

async function unitId() {
  const { rows } = await pool.query(`INSERT INTO units (name, abrev) VALUES ('Kilogramos', 'kg') RETURNING id`);
  return rows[0].id;
}

describe('product maximum', () => {
  it('is saved, returned with products and stock, changed and cleared', async () => {
    const admin = await agentFor('admin', 'max-admin@example.com');
    const unit = await unitId();
    const created = await admin.post('/api/products').send({ name: 'Harina', unitBaseId: unit, minStock: 10, maxStock: 50, suppliers: await supplierLinks(pool) });
    expect(created.status).toBe(201);
    expect(created.body.product.maxStock).toBe(50);
    const id = created.body.product.id;

    const stock = await admin.get('/api/stock');
    expect(stock.body.products.find((p) => p.id === id).maxStock).toBe(50);

    const changed = await admin.patch(`/api/products/${id}`).send({ maxStock: '40,5' });
    expect(changed.status).toBe(200);
    expect((await admin.get(`/api/products/${id}`)).body.product.maxStock).toBe(40.5);

    // Not sent: kept. Empty: cleared.
    await admin.patch(`/api/products/${id}`).send({ name: 'Harina de fuerza' });
    expect((await admin.get(`/api/products/${id}`)).body.product.maxStock).toBe(40.5);
    await admin.patch(`/api/products/${id}`).send({ maxStock: '' });
    expect((await admin.get(`/api/products/${id}`)).body.product.maxStock).toBe(null);
  });

  it('must be greater than the minimum', async () => {
    const admin = await agentFor('admin', 'max-admin2@example.com');
    const unit = await unitId();
    const bad = await admin.post('/api/products').send({ name: 'Sal', unitBaseId: unit, minStock: 10, maxStock: 10 });
    expect(bad.status).toBe(400);
    expect(bad.body.error).toBe('El máximo tiene que ser mayor que el mínimo');

    const ok = await admin.post('/api/products').send({ name: 'Sal', unitBaseId: unit, minStock: 10, maxStock: 20, suppliers: await supplierLinks(pool) });
    expect(ok.status).toBe(201);
    // Raising the minimum to the maximum is refused too.
    const raise = await admin.patch(`/api/products/${ok.body.product.id}`).send({ minStock: 20 });
    expect(raise.status).toBe(400);
    const notNumber = await admin.patch(`/api/products/${ok.body.product.id}`).send({ maxStock: 'mucho' });
    expect(notNumber.status).toBe(400);

    await expect(
      pool.query(`UPDATE products SET max_stock = 5 WHERE id = $1`, [ok.body.product.id]),
    ).rejects.toMatchObject({ code: '23514' });
  });

  it('only admins can set it', async () => {
    const unit = await unitId();
    const { rows } = await pool.query(
      `INSERT INTO products (name, unit_base_id, min_stock) VALUES ('Aceite', $1, 2) RETURNING id`,
      [unit],
    );
    const shop = await agentFor('user', 'max-shop@example.com');
    const res = await shop.patch(`/api/products/${rows[0].id}`).send({ maxStock: 30 });
    expect(res.status).toBe(403);
    const after = await pool.query(`SELECT max_stock FROM products WHERE id = $1`, [rows[0].id]);
    expect(after.rows[0].max_stock).toBe(null);
  });
});

describe('stock status rule (backend mirror)', () => {
  it('matches the three statuses', () => {
    expect(stockStatus(0, 10, 20)).toBe('en_rotura');
    expect(stockStatus(9.9, 10, 20)).toBe('en_rotura');
    expect(stockStatus(10, 10, 20)).toBe('casi_minimo');
    expect(stockStatus(12, 10, 20)).toBe('casi_minimo');
    expect(stockStatus(12.1, 10, 20)).toBe('ok');
    expect(stockStatus(25, 10, 20)).toBe('encima_maximo');
    expect(stockStatus(0, 0, null)).toBe('ok');
    expect(stockStatus(1000, 10, null)).toBe('ok');
  });
});
