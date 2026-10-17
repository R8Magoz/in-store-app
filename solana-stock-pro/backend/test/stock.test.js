import { describe, expect, it } from 'vitest';
import request from 'supertest';
import { createApp } from '../src/app.js';
import { pool } from '../src/db.js';
import { closeCountSession, getStock, insertMovement } from '../src/services/stock.js';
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

async function seedProduct(name = 'Producto stock') {
  const unit = await pool.query(
    `INSERT INTO units (name, abrev) VALUES ('Kilogramos-${name}', 'kg') RETURNING id`,
  );
  const { rows } = await pool.query(
    `INSERT INTO products (name, unit_base_id, min_stock, target_stock)
     VALUES ($1, $2, 5, 20) RETURNING id`,
    [name, unit.rows[0].id],
  );
  return rows[0].id;
}

describe('stock ledger', () => {
  it('stock equals the sum of movements', async () => {
    const productId = await seedProduct('Sum test');
    const client = await pool.connect();
    try {
      await client.query('BEGIN');
      await insertMovement(client, {
        productId,
        quantity: 10,
        type: 'inicial',
        reason: 'inicio',
      });
      await insertMovement(client, {
        productId,
        quantity: -2,
        type: 'merma',
        reason: 'roto',
      });
      await insertMovement(client, {
        productId,
        quantity: 5,
        type: 'entrada',
        reason: 'compra',
      });
      await client.query('COMMIT');
    } finally {
      client.release();
    }
    const rows = await getStock([productId]);
    expect(rows[0].quantity).toBe(13);
  });

  it('closing a count creates exactly the diffs at close time', async () => {
    const admin = await loginAs('admin', 'admin-count@example.com');
    const productId = await seedProduct('Count close');

    const client = await pool.connect();
    try {
      await client.query('BEGIN');
      await insertMovement(client, {
        productId,
        quantity: 10,
        type: 'inicial',
        reason: 'inicio',
      });
      await client.query('COMMIT');
    } finally {
      client.release();
    }

    const start = await admin.post('/api/stock/counts/sessions').send({});
    expect(start.status).toBe(201);
    const sessionId = start.body.session.id;

    const line = await admin.put(`/api/stock/counts/sessions/${sessionId}/lines`).send({
      productId,
      countedQty: 7,
    });
    expect(line.status).toBe(200);

    // Movement between counting and closing must be respected
    const mid = await pool.connect();
    try {
      await mid.query('BEGIN');
      await insertMovement(mid, {
        productId,
        quantity: -1,
        type: 'merma',
        reason: 'caducado',
      });
      await mid.query('COMMIT');
    } finally {
      mid.release();
    }
    // Stock now 9; counted 7 → diff -2

    const close = await admin.post(`/api/stock/counts/sessions/${sessionId}/close`).send({});
    expect(close.status).toBe(200);
    expect(close.body.movements).toHaveLength(1);
    expect(close.body.movements[0].quantity).toBe(-2);
    expect(close.body.movements[0].type).toBe('conteo_ajuste');

    const stock = await getStock([productId]);
    expect(stock[0].quantity).toBe(7);
  });

  it('two concurrent closes → one succeeds, one 409', async () => {
    const admin = await loginAs('admin', 'admin-race@example.com');
    const productId = await seedProduct('Race close');
    const client = await pool.connect();
    try {
      await client.query('BEGIN');
      await insertMovement(client, {
        productId,
        quantity: 4,
        type: 'inicial',
        reason: 'inicio',
      });
      await client.query('COMMIT');
    } finally {
      client.release();
    }

    const start = await admin.post('/api/stock/counts/sessions').send({});
    const sessionId = start.body.session.id;
    await admin.put(`/api/stock/counts/sessions/${sessionId}/lines`).send({
      productId,
      countedQty: 4,
    });

    const { rows: users } = await pool.query(`SELECT id FROM users WHERE email = 'admin-race@example.com'`);
    const actorId = users[0].id;

    const results = await Promise.allSettled([
      closeCountSession(sessionId, actorId),
      closeCountSession(sessionId, actorId),
    ]);
    const fulfilled = results.filter((r) => r.status === 'fulfilled');
    const rejected = results.filter((r) => r.status === 'rejected');
    expect(fulfilled).toHaveLength(1);
    expect(rejected).toHaveLength(1);
    expect(rejected[0].reason.status).toBe(409);
  });

  it('user cannot POST /api/stock/movements', async () => {
    const user = await loginAs('user', 'user-stock@example.com');
    const productId = await seedProduct('User deny');
    const res = await user.post('/api/stock/movements').send({
      productId,
      type: 'entrada',
      quantity: 1,
      reason: 'no',
    });
    expect(res.status).toBe(403);
  });
});
