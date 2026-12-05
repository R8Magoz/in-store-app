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

async function confirmRemaining(agent, sessionId, skipIds) {
  const { rows } = await pool.query(
    `SELECT p.id, COALESCE(ps.quantity, 0)::float8 AS qty
     FROM products p
     LEFT JOIN product_stock ps ON ps.product_id = p.id
     WHERE p.is_active = TRUE
       AND NOT (p.id = ANY($1::uuid[]))`,
    [skipIds],
  );
  for (const row of rows) {
    const res = await agent.put(`/api/stock/counts/sessions/${sessionId}/lines`).send({
      productId: row.id,
      countedQty: Number(row.qty),
      reviewed: true,
    });
    expect(res.status).toBe(200);
  }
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
    expect(line.body.line.reviewed).toBe(true);
    await confirmRemaining(admin, sessionId, [productId]);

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
    await confirmRemaining(admin, sessionId, [productId]);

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

  it('close is blocked until every active product is reviewed', async () => {
    const admin = await loginAs('admin', 'admin-pending@example.com');
    const counted = await seedProduct('Reviewed');
    await seedProduct('Still pending');
    const start = await admin.post('/api/stock/counts/sessions').send({});
    expect(start.status).toBe(201);
    const sessionId = start.body.session.id;
    await admin.put(`/api/stock/counts/sessions/${sessionId}/lines`).send({
      productId: counted,
      countedQty: 1,
    });
    const close = await admin.post(`/api/stock/counts/sessions/${sessionId}/close`).send({});
    expect(close.status).toBe(400);
    expect(close.body.error).toBe('Faltan productos por revisar y confirmar');
    await admin.put(`/api/stock/counts/sessions/${sessionId}/lines`).send({
      productId: counted,
      countedQty: 1,
      reviewed: false,
    });
    const reopened = await admin.get(`/api/stock/counts/sessions/${sessionId}`);
    const line = reopened.body.lines.find((l) => l.productId === counted);
    expect(line.reviewed).toBe(false);
    expect(line.reopenedAt).toBeTruthy();
  });

  it('a line edit waits while the session row is locked for close', async () => {
    await pool.query(
      `UPDATE count_sessions SET status = 'cancelado', closed_at = now() WHERE status = 'abierto'`,
    );
    const admin = await loginAs('admin', 'admin-lock@example.com');
    const productId = await seedProduct('Session lock');
    const start = await admin.post('/api/stock/counts/sessions').send({});
    expect(start.status).toBe(201);
    const sessionId = start.body.session.id;
    await admin.put(`/api/stock/counts/sessions/${sessionId}/lines`).send({
      productId,
      countedQty: 1,
    });

    const holder = await pool.connect();
    try {
      await holder.query('BEGIN');
      await holder.query(`SELECT id FROM count_sessions WHERE id = $1 FOR UPDATE`, [sessionId]);

      const pending = admin.put(`/api/stock/counts/sessions/${sessionId}/lines`).send({
        productId,
        countedQty: 2,
        reviewed: false,
      });
      const duringLock = await Promise.race([
        pending.then((res) => ({ done: true, res })),
        new Promise((resolve) => setTimeout(() => resolve({ done: false }), 400)),
      ]);
      expect(duringLock.done).toBe(false);

      await holder.query('ROLLBACK');
      const saved = await pending;
      expect(saved.status).toBe(200);
      expect(saved.body.line.reviewed).toBe(false);
      expect(saved.body.line.countedQty).toBe(2);
    } finally {
      await holder.query('ROLLBACK').catch(() => {});
      holder.release();
    }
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
