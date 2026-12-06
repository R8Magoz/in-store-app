import { describe, expect, it } from 'vitest';
import ExcelJS from 'exceljs';
import request from 'supertest';
import { createApp } from '../src/app.js';
import { pool } from '../src/db.js';
import { insertMovement, madridWeekday } from '../src/services/stock.js';
import { insertUser } from './helpers/users.js';

const app = createApp();

async function login(email, role = 'admin') {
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

async function seedProduct(name, minStock = 6) {
  const unit = await pool.query(
    `INSERT INTO units (name, abrev, sort_order) VALUES ('Unidades-${name}', 'ud', 0) RETURNING id`,
  );
  const { rows } = await pool.query(
    `INSERT INTO products (name, unit_base_id, min_stock, target_stock, count_frequency, count_order)
     VALUES ($1, $2, $3, 0, 'daily', 0) RETURNING id`,
    [name, unit.rows[0].id, minStock],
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

describe('WP4 historial + export', () => {
  it('lists belowMinCount, exposes corrections, and exports three sheets', async () => {
    const admin = await login('wp4-export-admin@example.com', 'admin');
    const agent = await login('wp4-export-user@example.com', 'user');
    const productId = await seedProduct(`WP4 Export ${Date.now()}`, 6);

    const emp = await pool.query(`INSERT INTO employees (name) VALUES ('WP4 Contador') RETURNING id, name`);

    const started = await agent.post('/api/stock/counts/sessions').send({});
    expect(started.status).toBe(201);
    const sessionId = started.body.session.id;

    await agent.put(`/api/stock/counts/sessions/${sessionId}/lines`).send({
      productId,
      countedQty: 4,
      reviewed: true,
    });
    await confirmDueRemaining(agent, sessionId, [productId]);

    const submit = await agent.post(`/api/stock/counts/sessions/${sessionId}/submit`).send({
      employeeId: emp.rows[0].id,
    });
    expect(submit.status).toBe(200);

    const list = await agent.get('/api/stock/counts/sessions?status=cerrado');
    expect(list.status).toBe(200);
    const row = list.body.sessions.find((s) => s.id === sessionId);
    expect(row).toBeTruthy();
    expect(row.countedByName).toBe('WP4 Contador');
    expect(row.belowMinCount).toBeGreaterThanOrEqual(1);
    expect(row.revision).toBe(1);

    const reopen = await agent.post(`/api/stock/counts/sessions/${sessionId}/reopen`).send({});
    expect(reopen.status).toBe(200);
    await agent.put(`/api/stock/counts/sessions/${sessionId}/lines`).send({
      productId,
      countedQty: 8,
      reviewed: true,
    });
    await confirmDueRemaining(agent, sessionId, [productId]);
    const resubmit = await agent.post(`/api/stock/counts/sessions/${sessionId}/submit`).send({
      employeeId: emp.rows[0].id,
    });
    expect(resubmit.status).toBe(200);
    expect(resubmit.body.corrections.length).toBeGreaterThanOrEqual(1);

    const detail = await agent.get(`/api/stock/counts/sessions/${sessionId}`);
    expect(detail.status).toBe(200);
    expect(detail.body.corrections.length).toBeGreaterThanOrEqual(1);
    expect(detail.body.corrections[0].oldQty).toBe(4);
    expect(detail.body.corrections[0].newQty).toBe(8);

    const list2 = await agent.get('/api/stock/counts/sessions?status=cerrado');
    const row2 = list2.body.sessions.find((s) => s.id === sessionId);
    expect(row2.revision).toBe(2);
    expect(row2.correctionCount).toBeGreaterThanOrEqual(1);

    const denied = await agent.post('/api/exports/counts.xlsx').send({});
    expect(denied.status).toBe(403);

    const exported = await admin
      .post('/api/exports/counts.xlsx')
      .buffer(true)
      .parse((res, callback) => {
        const chunks = [];
        res.setEncoding('binary');
        res.on('data', (chunk) => chunks.push(Buffer.from(chunk, 'binary')));
        res.on('end', () => callback(null, Buffer.concat(chunks)));
      })
      .send({});
    expect(exported.status).toBe(200);
    expect(exported.headers['content-type']).toMatch(/spreadsheetml/);
    const workbook = new ExcelJS.Workbook();
    await workbook.xlsx.load(exported.body);
    expect(workbook.worksheets.map((s) => s.name)).toEqual(['Conteos', 'Correcciones', 'Productos']);
    expect(workbook.getWorksheet('Conteos').rowCount).toBeGreaterThan(1);
    expect(workbook.getWorksheet('Productos').rowCount).toBeGreaterThan(1);
  });
});
