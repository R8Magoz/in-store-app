import { describe, expect, it } from 'vitest';
import request from 'supertest';
import { createApp } from '../src/app.js';
import { pool } from '../src/db.js';
import { insertMovement, madridWeekday } from '../src/services/stock.js';
import { insertUser } from './helpers/users.js';

const app = createApp();

async function login(email, role = 'user') {
  await insertUser(pool, {
    email,
    password: 'ValidPass12',
    role,
    passwordResetRequired: false,
  });
  const agent = request.agent(app);
  const loginRes = await agent.post('/api/auth/login').send({ email, password: 'ValidPass12' });
  expect(loginRes.status).toBe(200);
  return agent;
}

async function seedDueProduct(name) {
  const unit = await pool.query(
    `INSERT INTO units (name, abrev, sort_order) VALUES ('Unidades-${name}', 'ud', 0) RETURNING id`,
  );
  const { rows } = await pool.query(
    `INSERT INTO products (name, unit_base_id, min_stock, target_stock, count_frequency, count_order)
     VALUES ($1, $2, 6, 0, 'daily', 0) RETURNING id`,
    [name, unit.rows[0].id],
  );
  const productId = rows[0].id;
  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    await insertMovement(client, {
      productId,
      quantity: 10,
      type: 'inicial',
      reason: 'seed',
    });
    await client.query('COMMIT');
  } finally {
    client.release();
  }
  return productId;
}

async function confirmDueRemaining(agent, sessionId, skipIds) {
  const weekday = madridWeekday();
  const { rows } = await pool.query(
    `SELECT p.id, COALESCE(ps.quantity, 0)::float8 AS qty
     FROM products p
     LEFT JOIN product_stock ps ON ps.product_id = p.id
     WHERE p.is_active = TRUE
       AND (
         p.count_frequency = 'daily'
         OR (p.count_frequency = 'weekly' AND p.count_weekday = $2)
       )
       AND NOT (p.id = ANY($1::uuid[]))`,
    [skipIds, weekday],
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

describe('WP3 conteo submit', () => {
  it('lets the shop list active employees for the name dropdown', async () => {
    const agent = await login('wp3-emp-list@example.com', 'user');
    await pool.query(`INSERT INTO employees (name) VALUES ('Ana WP3 List')`);
    const res = await agent.get('/api/employees');
    expect(res.status).toBe(200);
    expect(res.body.employees.some((e) => e.name === 'Ana WP3 List')).toBe(true);
  });

  it('submits with counted_by_name snapshot, reopens, and records corrections', async () => {
    const admin = await login('wp3-submit-admin@example.com', 'admin');
    const agent = await login('wp3-submit@example.com', 'user');
    const productId = await seedDueProduct(`Submit snapshot ${Date.now()}`);
    const emp = await pool.query(
      `INSERT INTO employees (name) VALUES ('Marc WP3 ${Date.now()}') RETURNING id, name`,
    );

    const openExisting = await agent.get('/api/stock/counts/sessions/open');
    if (openExisting.body.session?.id) {
      await admin.post(`/api/stock/counts/sessions/${openExisting.body.session.id}/cancel`).send({});
    }

    const started = await agent.post('/api/stock/counts/sessions').send({});
    expect(started.status).toBe(201);
    const sessionId = started.body.session.id;

    const line = await agent.put(`/api/stock/counts/sessions/${sessionId}/lines`).send({
      productId,
      countedQty: 4,
      reviewed: true,
    });
    expect(line.status).toBe(200);
    await confirmDueRemaining(agent, sessionId, [productId]);

    const submit = await agent.post(`/api/stock/counts/sessions/${sessionId}/submit`).send({
      employeeId: emp.rows[0].id,
    });
    expect(submit.status).toBe(200);
    expect(submit.body.session.countedByName).toBe(emp.rows[0].name);
    expect(submit.body.session.revision).toBe(1);
    expect(submit.body.firstSubmit).toBe(true);

    const { rows: stock } = await pool.query(
      `SELECT quantity::float8 AS q FROM product_stock WHERE product_id = $1`,
      [productId],
    );
    expect(stock[0].q).toBe(4);

    const reopen = await agent.post(`/api/stock/counts/sessions/${sessionId}/reopen`).send({});
    expect(reopen.status).toBe(200);
    expect(reopen.body.session.status).toBe('abierto');

    const corrected = await agent.put(`/api/stock/counts/sessions/${sessionId}/lines`).send({
      productId,
      countedQty: 7,
      reviewed: true,
    });
    expect(corrected.status).toBe(200);

    const resubmit = await agent.post(`/api/stock/counts/sessions/${sessionId}/submit`).send({
      employeeId: emp.rows[0].id,
    });
    expect(resubmit.status).toBe(200);
    expect(resubmit.body.firstSubmit).toBe(false);
    expect(resubmit.body.corrections).toHaveLength(1);
    expect(resubmit.body.corrections[0].oldQty).toBe(4);
    expect(resubmit.body.corrections[0].newQty).toBe(7);
    expect(resubmit.body.corrections[0].employeeName).toBe(emp.rows[0].name);
    expect(resubmit.body.session.revision).toBe(2);

    const { rows: stock2 } = await pool.query(
      `SELECT quantity::float8 AS q FROM product_stock WHERE product_id = $1`,
      [productId],
    );
    expect(stock2[0].q).toBe(7);
  });
});
