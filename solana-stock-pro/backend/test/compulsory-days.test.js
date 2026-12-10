import { describe, expect, it } from 'vitest';
import request from 'supertest';
import { createApp } from '../src/app.js';
import { pool } from '../src/db.js';
import { buildCountEmailRows, renderCountEmail } from '../src/services/countEmails.js';
import { insertMovement, madridIsoWeekday } from '../src/services/stock.js';
import { insertUser } from './helpers/users.js';

const app = createApp();
const ALL = [1, 2, 3, 4, 5, 6, 7];

async function login(email, role = 'user') {
  await insertUser(pool, { email, password: 'ValidPass12', role, passwordResetRequired: false });
  const agent = request.agent(app);
  const res = await agent.post('/api/auth/login').send({ email, password: 'ValidPass12' });
  expect(res.status).toBe(200);
  return agent;
}

async function seedProduct(name, compulsoryDays, { minStock = 0, stock = 10 } = {}) {
  const unit = await pool.query(
    `INSERT INTO units (name, abrev, sort_order) VALUES ($1, 'ud', 0) RETURNING id`,
    [`Unidades-${name}`],
  );
  const { rows } = await pool.query(
    `INSERT INTO products (name, unit_base_id, min_stock, target_stock, compulsory_days, count_order)
     VALUES ($1, $2, $3, 0, $4, 0) RETURNING id`,
    [name, unit.rows[0].id, minStock, compulsoryDays],
  );
  if (stock) {
    const client = await pool.connect();
    try {
      await client.query('BEGIN');
      await insertMovement(client, { productId: rows[0].id, quantity: stock, type: 'inicial', reason: 'seed' });
      await client.query('COMMIT');
    } finally {
      client.release();
    }
  }
  return rows[0].id;
}

async function employee(name = 'Ana Obligatorios') {
  const { rows } = await pool.query(`INSERT INTO employees (name) VALUES ($1) RETURNING id`, [name]);
  return rows[0].id;
}

async function save(agent, sessionId, productId, countedQty) {
  const res = await agent
    .put(`/api/stock/counts/sessions/${sessionId}/lines`)
    .send({ productId, countedQty, reviewed: true });
  expect(res.status).toBe(200);
}

async function stockOf(productId) {
  const { rows } = await pool.query(
    `SELECT COALESCE(SUM(quantity), 0)::float8 AS q FROM stock_movements WHERE product_id = $1`,
    [productId],
  );
  return rows[0].q;
}

/** Any ISO weekday other than today's (Madrid). */
function otherDay() {
  return (madridIsoWeekday() % 7) + 1;
}

describe('compulsory days per product', () => {
  it('submit waits for compulsory products only; optional may stay empty, saved optional is included', async () => {
    const agent = await login('compulsory-submit@example.com');
    const empId = await employee();
    const compulsory = await seedProduct('Obligatorio hoy', ALL);
    const optionalSaved = await seedProduct('Opcional guardado', []);
    const optionalEmpty = await seedProduct('Opcional otro día', [otherDay()]);

    const started = await agent.post('/api/stock/counts/sessions').send({});
    expect(started.status).toBe(201);
    const sessionId = started.body.session.id;

    const open = await agent.get('/api/stock/counts/sessions/open');
    expect(open.body.session.dueCount).toBe(1);

    // Only an optional product saved: blocked.
    await save(agent, sessionId, optionalSaved, 3);
    const blocked = await agent.post(`/api/stock/counts/sessions/${sessionId}/submit`).send({ employeeId: empId });
    expect(blocked.status).toBe(400);
    expect(blocked.body.error).toBe('Faltan productos por revisar y confirmar');

    // Compulsory saved, one optional still empty: allowed.
    await save(agent, sessionId, compulsory, 8);
    const sent = await agent.post(`/api/stock/counts/sessions/${sessionId}/submit`).send({ employeeId: empId });
    expect(sent.status).toBe(200);

    // The saved optional product is part of the count (line + stock adjustment).
    const { rows: lines } = await pool.query(
      `SELECT product_id FROM count_lines WHERE session_id = $1 AND reviewed = TRUE`,
      [sessionId],
    );
    expect(lines.map((l) => l.product_id).sort()).toEqual([compulsory, optionalSaved].sort());
    expect(await stockOf(optionalSaved)).toBe(3);
    expect(await stockOf(compulsory)).toBe(8);

    // The unsaved optional product is absent, not zero: no line, stock unchanged.
    const { rows: none } = await pool.query(
      `SELECT 1 FROM count_lines WHERE session_id = $1 AND product_id = $2`,
      [sessionId, optionalEmpty],
    );
    expect(none).toHaveLength(0);
    expect(await stockOf(optionalEmpty)).toBe(10);
  });

  it('stores the compulsory set on send; later settings changes do not alter it', async () => {
    const agent = await login('compulsory-snapshot@example.com');
    const admin = await login('compulsory-snapshot-admin@example.com', 'admin');
    const empId = await employee('Ana Snapshot');
    const compulsory = await seedProduct('Snapshot obligatorio', ALL);
    const optional = await seedProduct('Snapshot opcional', []);

    const sessionId = (await agent.post('/api/stock/counts/sessions').send({})).body.session.id;
    await save(agent, sessionId, compulsory, 5);
    await save(agent, sessionId, optional, 2);
    const sent = await agent.post(`/api/stock/counts/sessions/${sessionId}/submit`).send({ employeeId: empId });
    expect(sent.status).toBe(200);

    const { rows } = await pool.query(`SELECT compulsory_product_ids FROM count_sessions WHERE id = $1`, [sessionId]);
    expect(rows[0].compulsory_product_ids).toEqual([compulsory]);

    // Settings change afterwards: swap which product is compulsory.
    expect((await admin.patch(`/api/products/${compulsory}`).send({ compulsoryDays: [] })).status).toBe(200);
    expect((await admin.patch(`/api/products/${optional}`).send({ compulsoryDays: ALL })).status).toBe(200);

    const { rows: after } = await pool.query(`SELECT compulsory_product_ids FROM count_sessions WHERE id = $1`, [sessionId]);
    expect(after[0].compulsory_product_ids).toEqual([compulsory]);
    const detail = await agent.get(`/api/stock/counts/sessions/${sessionId}`);
    const byId = Object.fromEntries(detail.body.lines.map((l) => [l.productId, l.compulsory]));
    expect(byId[compulsory]).toBe(true);
    expect(byId[optional]).toBe(false);
    const list = await agent.get('/api/stock/counts/sessions?status=cerrado');
    expect(list.body.sessions.find((s) => s.id === sessionId).optionalCount).toBe(1);
  });

  it('uses the Madrid weekday of the session start (count started at 00:30)', async () => {
    const agent = await login('compulsory-boundary@example.com');
    const empId = await employee('Ana Medianoche');
    const lunes = await seedProduct('Obligatorio lunes', [1]);
    const domingo = await seedProduct('Obligatorio domingo', [7]);

    // lunes 7 de diciembre de 2026, 00:30 Europe/Madrid = domingo 23:30 UTC
    const { rows } = await pool.query(
      `INSERT INTO count_sessions (status, started_at) VALUES ('abierto', '2026-12-06T23:30:00Z') RETURNING id`,
    );
    const sessionId = rows[0].id;

    const open = await agent.get('/api/stock/counts/sessions/open');
    expect(open.body.session.dueCount).toBe(1);

    // Sunday's product (UTC day) is optional; Monday's (Madrid day) is compulsory.
    await save(agent, sessionId, domingo, 1);
    const blocked = await agent.post(`/api/stock/counts/sessions/${sessionId}/submit`).send({ employeeId: empId });
    expect(blocked.status).toBe(400);
    await save(agent, sessionId, lunes, 1);
    const sent = await agent.post(`/api/stock/counts/sessions/${sessionId}/submit`).send({ employeeId: empId });
    expect(sent.status).toBe(200);
    const { rows: snap } = await pool.query(`SELECT compulsory_product_ids FROM count_sessions WHERE id = $1`, [sessionId]);
    expect(snap[0].compulsory_product_ids).toEqual([lunes]);
  });

  it('low stock uses the latest registered value per product, with its date', async () => {
    const admin = await login('compulsory-lowstock@example.com', 'admin');
    const weekly = await seedProduct('Harina registrada antes', [1], { minStock: 10 });
    const daily = await seedProduct('Sal contada hoy', ALL, { minStock: 2 });

    // Older sent count (two days ago) registered 4 for the weekly product.
    const { rows: older } = await pool.query(
      `INSERT INTO count_sessions (status, started_at, closed_at, submitted_at)
       VALUES ('cerrado', now() - interval '2 days', now() - interval '2 days', now() - interval '2 days')
       RETURNING id, started_at`,
    );
    await pool.query(
      `INSERT INTO count_lines (session_id, product_id, counted_qty, reviewed, reviewed_at)
       VALUES ($1, $2, 4, TRUE, now())`,
      [older[0].id, weekly],
    );
    // Today's count did not include it (optional, left empty).
    const { rows: today } = await pool.query(
      `INSERT INTO count_sessions (status, started_at, closed_at, submitted_at)
       VALUES ('cerrado', now(), now(), now()) RETURNING id`,
    );
    await pool.query(
      `INSERT INTO count_lines (session_id, product_id, counted_qty, reviewed, reviewed_at)
       VALUES ($1, $2, 20, TRUE, now())`,
      [today[0].id, daily],
    );

    const resumen = await admin.get('/api/orders/resumen');
    expect(resumen.status).toBe(200);
    const lines = resumen.body.blocks.flatMap((b) => b.lines);
    const line = lines.find((l) => l.productId === weekly);
    expect(line).toBeTruthy();
    expect(line.registrado).toBe(4);
    expect(new Date(line.registeredAt).toISOString()).toBe(new Date(older[0].started_at).toISOString());
    expect(lines.find((l) => l.productId === daily)).toBeUndefined();

    // The email for today's count shows the older value with its date.
    const rows = await buildCountEmailRows(today[0].id, { fullSummary: false });
    const row = rows.find((r) => r.productId === weekly);
    expect(row.registrado).toBe(4);
    const { rows: sess } = await pool.query(
      `SELECT started_at, submitted_at, closed_at FROM count_sessions WHERE id = $1`,
      [today[0].id],
    );
    const rendered = renderCountEmail({
      session: {
        startedAt: sess[0].started_at,
        submittedAt: sess[0].submitted_at,
        closedAt: sess[0].closed_at,
        revision: 1,
      },
      rows,
      fullSummary: false,
    });
    expect(rendered.text).toMatch(/Harina registrada antes \(registrado el \S+ \d+\)/);
  });
});
