import { describe, expect, it } from 'vitest';
import ExcelJS from 'exceljs';
import request from 'supertest';
import { createApp } from '../src/app.js';
import { pool } from '../src/db.js';
import { insertMovement, madridIsoWeekday } from '../src/services/stock.js';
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
  const weekday = madridIsoWeekday();
  const { rows } = await pool.query(
    `SELECT p.id, COALESCE(ps.quantity, 0)::float8 AS qty
     FROM products p
     LEFT JOIN product_stock ps ON ps.product_id = p.id
     WHERE p.is_active = TRUE
       AND $2::smallint = ANY (p.compulsory_days)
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

function todayYmd() {
  return new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Europe/Madrid',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).format(new Date());
}

describe('WP4 historial + export', () => {
  it('lists belowMinCount, exposes corrections, and exports the two sheets for a day', async () => {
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
    expect(row.alertCount).toBeUndefined();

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

    const detail = await agent.get(`/api/stock/counts/sessions/${sessionId}`);
    expect(detail.status).toBe(200);
    expect(detail.body.corrections.length).toBeGreaterThanOrEqual(1);

    const badRange = await admin.post('/api/exports/counts.xlsx').send({
      desde: '2026-12-10',
      hasta: '2026-12-01',
    });
    expect(badRange.status).toBe(400);

    const ymd = todayYmd();
    const exported = await admin
      .post('/api/exports/counts.xlsx')
      .buffer(true)
      .parse((res, callback) => {
        const chunks = [];
        res.setEncoding('binary');
        res.on('data', (chunk) => chunks.push(Buffer.from(chunk, 'binary')));
        res.on('end', () => callback(null, Buffer.concat(chunks)));
      })
      .send({ desde: ymd, hasta: ymd });
    expect(exported.status).toBe(200);
    expect(exported.headers['content-type']).toMatch(/spreadsheetml/);
    const workbook = new ExcelJS.Workbook();
    await workbook.xlsx.load(exported.body);
    expect(workbook.worksheets.map((s) => s.name)).toEqual(['Conteos', 'Por producto']);
    expect(decodeURIComponent(exported.headers['content-disposition'])).toContain('Solana conteo ');
    // No prices in the export (the app does not use them).
    for (const sheet of workbook.worksheets) {
      const cells = [];
      sheet.eachRow((row) => row.eachCell((c) => cells.push(String(c.value ?? ''))));
      expect(cells.filter((h) => /precio|€/i.test(h))).toEqual([]);
    }
    const conteos = workbook.getWorksheet('Conteos');
    expect(conteos.views?.[0]?.state).toBe('frozen');
    expect(conteos.getRow(1).getCell(1).value).toBe('Fecha');
    expect(conteos.rowCount).toBeGreaterThan(1);
    expect(conteos.getRow(2).getCell(1).value instanceof Date).toBe(true);
    // The corrected count is marked in the last column.
    const header = conteos.getRow(1).values;
    expect(header[header.length - 1]).toBe('Corregido');
    expect(conteos.getRow(2).getCell(8).value).toBe('Sí');
  });
});

describe('Historial and Excel order by the first send', () => {
  it('lists counts newest first by the time first sent, also after a correction, and the Excel log matches', async () => {
    const admin = await login('wp4-order-admin@example.com', 'admin');
    const insert = async (name, firstSent, lastSent, revision) => {
      const { rows } = await pool.query(
        `INSERT INTO count_sessions (status, started_at, closed_at, submitted_at, first_submitted_at, revision, counted_by_name)
         VALUES ('cerrado', $2::timestamptz - interval '20 minutes', $3, $3, $2, $4, $1) RETURNING id`,
        [name, firstSent, lastSent, revision],
      );
      return rows[0].id;
    };
    // 3 Nov 2026 in Madrid (CET, UTC+1): sent at 10:00, 11:00 (corrected at 14:00) and 12:00.
    const a = await insert('Orden A', '2026-11-03T09:00:00Z', '2026-11-03T09:00:00Z', 1);
    const b = await insert('Orden B', '2026-11-03T10:00:00Z', '2026-11-03T13:00:00Z', 2);
    const c = await insert('Orden C', '2026-11-03T11:00:00Z', '2026-11-03T11:00:00Z', 1);

    const list = await admin.get('/api/stock/counts/sessions?status=cerrado,abandonado');
    expect(list.status).toBe(200);
    const ours = list.body.sessions.filter((s) => [a, b, c].includes(s.id));
    expect(ours.map((s) => s.id)).toEqual([c, b, a]);
    expect(new Date(ours[1].firstSubmittedAt).toISOString()).toBe('2026-11-03T10:00:00.000Z');

    const detail = await admin.get(`/api/stock/counts/sessions/${b}`);
    expect(new Date(detail.body.session.firstSubmittedAt).toISOString()).toBe('2026-11-03T10:00:00.000Z');

    const exported = await admin
      .post('/api/exports/counts.xlsx')
      .buffer(true)
      .parse((res, callback) => {
        const chunks = [];
        res.setEncoding('binary');
        res.on('data', (chunk) => chunks.push(Buffer.from(chunk, 'binary')));
        res.on('end', () => callback(null, Buffer.concat(chunks)));
      })
      .send({ desde: '2026-11-03', hasta: '2026-11-03' });
    expect(exported.status).toBe(200);
    const workbook = new ExcelJS.Workbook();
    await workbook.xlsx.load(exported.body);
    const conteos = workbook.getWorksheet('Conteos');
    const rows = [2, 3, 4].map((r) => [conteos.getRow(r).getCell(3).value, conteos.getRow(r).getCell(5).value]);
    expect(rows).toEqual([
      ['12:00', 'Orden C'],
      ['11:00', 'Orden B'],
      ['10:00', 'Orden A'],
    ]);
    expect(conteos.getRow(3).getCell(8).value).toBe('Sí');
  });
});

describe('Excel export access and empty periods', () => {
  it('only admins can download or preview; the Tienda account gets 403', async () => {
    const shop = await login('export-shop@example.com', 'user');
    const body = { desde: '2026-11-01', hasta: '2026-11-30' };
    expect((await shop.post('/api/exports/counts.xlsx').send(body)).status).toBe(403);
    expect((await shop.get('/api/exports/preview?desde=2026-11-01&hasta=2026-11-30')).status).toBe(403);
  });

  it('an empty period returns a valid file with headers only', async () => {
    const admin = await login('export-empty-admin@example.com', 'admin');
    const res = await admin
      .post('/api/exports/counts.xlsx')
      .buffer(true)
      .parse((r, callback) => {
        const chunks = [];
        r.on('data', (chunk) => chunks.push(Buffer.from(chunk)));
        r.on('end', () => callback(null, Buffer.concat(chunks)));
      })
      .send({ desde: '2020-11-01', hasta: '2020-11-30' });
    expect(res.status).toBe(200);
    expect(res.headers['content-disposition']).toContain("filename*=UTF-8''Solana%20conteos%201%20a%2030%20nov%202020.xlsx");
    const wb = new ExcelJS.Workbook();
    await wb.xlsx.load(res.body);
    expect(wb.worksheets.map((s) => s.name)).toEqual(['Conteos', 'Por producto']);
    expect(wb.getWorksheet('Conteos').rowCount).toBe(1);
    const preview = await admin.get('/api/exports/preview?desde=2020-11-01&hasta=2020-11-30');
    expect(preview.status).toBe(200);
    expect(preview.body.preview).toMatchObject({ counts: 0, days: 30, mode: 'day' });
  });
});
