import { describe, expect, it } from 'vitest';
import request from 'supertest';
import { createApp } from '../src/app.js';
import { config } from '../src/config.js';
import { pool } from '../src/db.js';
import { insertUser } from './helpers/users.js';
import { supplierLinks } from './helpers/supplier.js';

const app = createApp();

async function loginAdmin(email = 'wp2-admin@example.com') {
  await insertUser(pool, {
    email,
    password: 'AdminPass12',
    role: 'admin',
    passwordResetRequired: false,
  });
  const agent = request.agent(app);
  const login = await agent.post('/api/auth/login').send({ email, password: 'AdminPass12' });
  expect(login.status).toBe(200);
  return agent;
}

describe('WP2 catalogue + employees', () => {
  it('compulsory days: defaults to every day, validates ISO weekdays, updates', async () => {
    const agent = await loginAdmin('wp2-week@example.com');
    const unit = await pool.query(
      `INSERT INTO units (name, abrev, sort_order) VALUES ('Kg', 'kg', 0) RETURNING id`,
    );
    const daily = await agent.post('/api/products').send({
      name: 'Harina diaria',
      unitBaseId: unit.rows[0].id,
      suppliers: await supplierLinks(pool),
    });
    expect(daily.status).toBe(201);
    expect(daily.body.product.compulsoryDays).toEqual([1, 2, 3, 4, 5, 6, 7]);
    expect(daily.body.product.countFrequency).toBeUndefined();

    for (const bad of [[0], [8], ['x'], 'lunes']) {
      const res = await agent.post('/api/products').send({
        name: 'Harina mala',
        unitBaseId: unit.rows[0].id,
        compulsoryDays: bad,
      });
      expect(res.status).toBe(400);
      expect(res.body.error).toBe('Los días obligatorios no son válidos');
    }

    const ok = await agent.post('/api/products').send({
      name: 'Harina lunes y jueves',
      unitBaseId: unit.rows[0].id,
      suppliers: await supplierLinks(pool),
      compulsoryDays: [4, 1, 4],
      minStock: 1,
    });
    expect(ok.status).toBe(201);
    expect(ok.body.product.compulsoryDays).toEqual([1, 4]);
    expect(ok.body.product.targetStock).toBeUndefined();

    const none = await agent
      .patch(`/api/products/${ok.body.product.id}`)
      .send({ compulsoryDays: [] });
    expect(none.status).toBe(200);
    expect(none.body.product.compulsoryDays).toEqual([]);
  });

  it('bulk compulsory days returns previous values for undo', async () => {
    const agent = await loginAdmin('wp2-bulk@example.com');
    const unit = await pool.query(
      `INSERT INTO units (name, abrev, sort_order) VALUES ('Ud bulk', 'ud', 0) RETURNING id`,
    );
    const a = await agent.post('/api/products').send({ name: 'Bulk A', unitBaseId: unit.rows[0].id, suppliers: await supplierLinks(pool) });
    const b = await agent
      .post('/api/products')
      .send({ name: 'Bulk B', unitBaseId: unit.rows[0].id, compulsoryDays: [3], suppliers: await supplierLinks(pool) });
    const ids = [a.body.product.id, b.body.product.id];

    const res = await agent.post('/api/products/compulsory-days').send({ productIds: ids, compulsoryDays: [1, 5] });
    expect(res.status).toBe(200);
    expect(res.body.updated).toBe(2);
    const prev = Object.fromEntries(res.body.previous.map((p) => [p.productId, p.compulsoryDays]));
    expect(prev[ids[0]]).toEqual([1, 2, 3, 4, 5, 6, 7]);
    expect(prev[ids[1]]).toEqual([3]);
    const { rows } = await pool.query(`SELECT compulsory_days FROM products WHERE id = ANY($1::uuid[])`, [ids]);
    for (const r of rows) expect(r.compulsory_days.map(Number)).toEqual([1, 5]);

    // Undo restores per-product values.
    const undo = await agent.post('/api/products/compulsory-days').send({ items: res.body.previous });
    expect(undo.status).toBe(200);
    const { rows: after } = await pool.query(
      `SELECT id, compulsory_days FROM products WHERE id = ANY($1::uuid[])`,
      [ids],
    );
    const byId = Object.fromEntries(after.map((r) => [r.id, r.compulsory_days.map(Number)]));
    expect(byId[ids[0]]).toEqual([1, 2, 3, 4, 5, 6, 7]);
    expect(byId[ids[1]]).toEqual([3]);
  });

  it('rejects non-image product photo uploads', async () => {
    const agent = await loginAdmin('wp2-photo@example.com');
    const res = await agent
      .post('/api/products/photo')
      .attach('photo', Buffer.from('%PDF-1.4 fake'), {
        filename: 'doc.pdf',
        contentType: 'application/pdf',
      });
    expect(res.status).toBe(400);
    expect(res.body.error).toBe('Solo se aceptan fotos (JPG, PNG, WebP o HEIC).');
  });

  it('blocks unit change when movements exist and AUTH_TEST_MODE is off', async () => {
    const prev = config.authTestMode;
    config.authTestMode = false;
    try {
      const agent = await loginAdmin('wp2-unit@example.com');
      const u1 = await pool.query(
        `INSERT INTO units (name, abrev, sort_order) VALUES ('Litros', 'L', 0) RETURNING id`,
      );
      const u2 = await pool.query(
        `INSERT INTO units (name, abrev, sort_order) VALUES ('Botellas', 'bot', 1) RETURNING id`,
      );
      const product = await pool.query(
        `INSERT INTO products (name, unit_base_id, min_stock, target_stock, count_frequency)
         VALUES ('Aceite movimientos', $1, 1, 3, 'daily') RETURNING id`,
        [u1.rows[0].id],
      );
      await pool.query(
        `INSERT INTO stock_movements (product_id, quantity, type, reason)
         VALUES ($1, 2, 'inicial', 'seed')`,
        [product.rows[0].id],
      );

      const patch = await agent.patch(`/api/products/${product.rows[0].id}`).send({
        unitBaseId: u2.rows[0].id,
      });
      expect(patch.status).toBe(400);
      expect(patch.body.error).toMatch(/movimientos de stock/i);
    } finally {
      config.authTestMode = prev;
    }
  });

  it('persists product walking order', async () => {
    const agent = await loginAdmin('wp2-order@example.com');
    const unit = await pool.query(
      `INSERT INTO units (name, abrev, sort_order) VALUES ('Ud', 'ud', 0) RETURNING id`,
    );
    const a = await agent.post('/api/products').send({
      name: 'Orden A',
      unitBaseId: unit.rows[0].id,
      suppliers: await supplierLinks(pool),
    });
    const b = await agent.post('/api/products').send({
      name: 'Orden B',
      unitBaseId: unit.rows[0].id,
      suppliers: await supplierLinks(pool),
    });
    expect(a.status).toBe(201);
    expect(b.status).toBe(201);

    const reorder = await agent.put('/api/products/order').send({
      ids: [b.body.product.id, a.body.product.id],
    });
    expect(reorder.status).toBe(200);

    const list = await agent.get('/api/products?inactive=1&limit=50');
    const ids = list.body.products
      .filter((p) => p.name === 'Orden A' || p.name === 'Orden B')
      .map((p) => p.id);
    expect(ids[0]).toBe(b.body.product.id);
    expect(ids[1]).toBe(a.body.product.id);
  });

  it('creates, renames and deactivates employees without hard delete', async () => {
    const agent = await loginAdmin('wp2-emp@example.com');
    const created = await agent.post('/api/employees').send({ name: 'Marc' });
    expect(created.status).toBe(201);
    const id = created.body.employee.id;

    const renamed = await agent.patch(`/api/employees/${id}`).send({ name: 'Marc Tienda' });
    expect(renamed.status).toBe(200);
    expect(renamed.body.employee.name).toBe('Marc Tienda');

    const off = await agent.patch(`/api/employees/${id}`).send({ isActive: false });
    expect(off.status).toBe(200);
    expect(off.body.employee.isActive).toBe(false);

    const { rows } = await pool.query(`SELECT is_active FROM employees WHERE id = $1`, [id]);
    expect(rows[0].is_active).toBe(false);

    const dup = await agent.post('/api/employees').send({ name: 'Marc Tienda' });
    expect(dup.status).toBe(409);
  });
});
