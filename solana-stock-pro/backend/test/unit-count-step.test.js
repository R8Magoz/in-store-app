import { describe, expect, it } from 'vitest';
import request from 'supertest';
import { createApp } from '../src/app.js';
import { pool } from '../src/db.js';
import { insertUser } from './helpers/users.js';

const app = createApp();

async function agentFor(role, email) {
  await insertUser(pool, { email, password: 'ValidPass12', role, passwordResetRequired: false });
  const agent = request.agent(app);
  const login = await agent.post('/api/auth/login').send({ email, password: 'ValidPass12' });
  expect(login.status).toBe(200);
  return agent;
}

async function seedKgProduct() {
  const unit = await pool.query(
    `INSERT INTO units (name, abrev, sort_order, count_step) VALUES ('Kilogramos', 'kg', 0, 0.5) RETURNING id`,
  );
  const product = await pool.query(
    `INSERT INTO products (name, unit_base_id, is_active) VALUES ('Harina', $1, TRUE) RETURNING id`,
    [unit.rows[0].id],
  );
  return { unitId: unit.rows[0].id, productId: product.rows[0].id };
}

describe('unit count step', () => {
  it('returns the unit step with units, products and stock', async () => {
    const admin = await agentFor('admin', 'step-admin@example.com');
    const { unitId, productId } = await seedKgProduct();

    const units = await admin.get('/api/units');
    expect(units.body.units.find((u) => u.id === unitId).countStep).toBe(0.5);

    const products = await admin.get('/api/products');
    expect(products.body.products.find((p) => p.id === productId).unitCountStep).toBe(0.5);

    const stock = await admin.get('/api/stock');
    expect(stock.body.products.find((p) => p.id === productId).unitCountStep).toBe(0.5);
  });

  it('new units default to 1, and an admin can change the step to 1 or 0,5 only', async () => {
    const admin = await agentFor('admin', 'step-admin2@example.com');
    const created = await admin.post('/api/units').send({ name: 'Botellas', abrev: 'botella' });
    expect(created.status).toBe(201);
    expect(created.body.unit.countStep).toBe(1);

    const half = await admin.patch(`/api/units/${created.body.unit.id}`).send({ countStep: '0,5' });
    expect(half.status).toBe(200);
    expect(half.body.unit.countStep).toBe(0.5);

    const rename = await admin.patch(`/api/units/${created.body.unit.id}`).send({ name: 'Botella' });
    expect(rename.body.unit.countStep).toBe(0.5);

    const bad = await admin.patch(`/api/units/${created.body.unit.id}`).send({ countStep: 0.1 });
    expect(bad.status).toBe(400);
    const badCreate = await admin.post('/api/units').send({ name: 'Manojos', abrev: 'manojo', countStep: 2 });
    expect(badCreate.status).toBe(400);
  });

  it('only admins can change the step', async () => {
    const { unitId } = await seedKgProduct();
    const shop = await agentFor('user', 'step-shop@example.com');
    const res = await shop.patch(`/api/units/${unitId}`).send({ countStep: 1 });
    expect(res.status).toBe(403);
    const { rows } = await pool.query(`SELECT count_step FROM units WHERE id = $1`, [unitId]);
    expect(Number(rows[0].count_step)).toBe(0.5);
  });

  it('the database refuses any other step', async () => {
    await expect(
      pool.query(`INSERT INTO units (name, abrev, count_step) VALUES ('Raro', 'r', 0.2)`),
    ).rejects.toMatchObject({ code: '23514' });
  });
});
