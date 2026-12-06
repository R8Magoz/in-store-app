import { describe, expect, it } from 'vitest';
import request from 'supertest';
import { createApp } from '../src/app.js';
import { config } from '../src/config.js';
import { pool } from '../src/db.js';
import { insertUser } from './helpers/users.js';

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
  it('requires countWeekday for weekly products', async () => {
    const agent = await loginAdmin('wp2-week@example.com');
    const unit = await pool.query(
      `INSERT INTO units (name, abrev, sort_order) VALUES ('Kg', 'kg', 0) RETURNING id`,
    );
    const res = await agent.post('/api/products').send({
      name: 'Harina semanal',
      unitBaseId: unit.rows[0].id,
      countFrequency: 'weekly',
    });
    expect(res.status).toBe(400);
    expect(res.body.error).toMatch(/día de la semana/i);

    const ok = await agent.post('/api/products').send({
      name: 'Harina semanal',
      unitBaseId: unit.rows[0].id,
      countFrequency: 'weekly',
      countWeekday: 2,
      minStock: 1,
    });
    expect(ok.status).toBe(201);
    expect(ok.body.product.countWeekday).toBe(2);
    expect(ok.body.product.targetStock).toBeUndefined();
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
      countFrequency: 'daily',
    });
    const b = await agent.post('/api/products').send({
      name: 'Orden B',
      unitBaseId: unit.rows[0].id,
      countFrequency: 'daily',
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
