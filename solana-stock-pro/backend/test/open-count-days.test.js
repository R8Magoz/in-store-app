import { describe, expect, it } from 'vitest';
import request from 'supertest';
import { createApp } from '../src/app.js';
import { pool } from '../src/db.js';
import { processDueCountEmails } from '../src/services/countEmails.js';
import { madridDayKey, madridWeekday } from '../src/services/stock.js';
import { insertUser } from './helpers/users.js';

const app = createApp();

async function login(email, role = 'user') {
  await insertUser(pool, { email, password: 'ValidPass12', role, passwordResetRequired: false });
  const agent = request.agent(app);
  const res = await agent.post('/api/auth/login').send({ email, password: 'ValidPass12' });
  expect(res.status).toBe(200);
  return agent;
}

/** An open count session started `daysAgo` days ago (yesterday by default). */
async function openSessionDaysAgo(daysAgo = 1) {
  const { rows } = await pool.query(
    `INSERT INTO count_sessions (status, started_at)
     VALUES ('abierto', now() - make_interval(days => $1))
     RETURNING id, started_at`,
    [daysAgo],
  );
  return rows[0];
}

async function seedProduct(name, frequency, weekday = null) {
  const unit = await pool.query(
    `INSERT INTO units (name, abrev, sort_order) VALUES ($1, 'ud', 0) RETURNING id`,
    [`Unidades-${name}`],
  );
  const { rows } = await pool.query(
    `INSERT INTO products (name, unit_base_id, min_stock, target_stock, count_frequency, count_weekday, count_order)
     VALUES ($1, $2, 0, 0, $3, $4, 0) RETURNING id`,
    [name, unit.rows[0].id, frequency, weekday],
  );
  return rows[0].id;
}

/** Confirm every product due on `weekday`, except `skipIds`. */
async function confirmDue(agent, sessionId, weekday, skipIds = []) {
  const { rows } = await pool.query(
    `SELECT p.id FROM products p
     WHERE p.is_active = TRUE
       AND (p.count_frequency = 'daily' OR (p.count_frequency = 'weekly' AND p.count_weekday = $1))
       AND NOT (p.id = ANY($2::uuid[]))`,
    [weekday, skipIds],
  );
  for (const row of rows) {
    const res = await agent
      .put(`/api/stock/counts/sessions/${sessionId}/lines`)
      .send({ productId: row.id, countedQty: 0, reviewed: true });
    expect(res.status).toBe(200);
  }
}

describe('count session left open from a previous day', () => {
  it('open session from yesterday: flagged, abandoned on "Empezar el conteo de hoy", no email', async () => {
    const agent = await login('open-days-user@example.com', 'user');
    await insertUser(pool, {
      email: 'open-days-admin@example.com',
      password: 'ValidPass12',
      role: 'admin',
      passwordResetRequired: false,
    });
    // Test tables are truncated between tests (products cascade), so seed one due product.
    await seedProduct('Diario open-days', 'daily');
    const old = await openSessionDaysAgo(1);

    // 1. Notice data: the open session is flagged as from a previous day.
    const open = await agent.get('/api/stock/counts/sessions/open');
    expect(open.status).toBe(200);
    expect(open.body.session.id).toBe(old.id);
    expect(open.body.session.isPreviousDay).toBe(true);
    expect(open.body.session.sessionDate).toBe(madridDayKey(old.started_at));
    expect(open.body.session.sessionDate < madridDayKey()).toBe(true);
    expect(open.body.session.dueCount).toBe(1);
    expect(open.body.session.reviewedCount).toBe(0);

    // 2. "Empezar el conteo de hoy".
    const res = await agent.post(`/api/stock/counts/sessions/${old.id}/abandon`).send({});
    expect(res.status).toBe(201);
    expect(res.body.abandoned.status).toBe('abandonado');
    expect(res.body.session.status).toBe('abierto');
    expect(madridDayKey(res.body.session.startedAt)).toBe(madridDayKey());

    // New open session is today's; old one is abandonado, no email due, no movements.
    const reopened = await agent.get('/api/stock/counts/sessions/open');
    expect(reopened.body.session.id).toBe(res.body.session.id);
    expect(reopened.body.session.isPreviousDay).toBe(false);
    const { rows: oldRows } = await pool.query(
      `SELECT status, email_due_at, closed_at FROM count_sessions WHERE id = $1`,
      [old.id],
    );
    expect(oldRows[0].status).toBe('abandonado');
    expect(oldRows[0].email_due_at).toBeNull();
    expect(oldRows[0].closed_at).not.toBeNull();
    const { rows: movs } = await pool.query(
      `SELECT 1 FROM stock_movements WHERE ref_id = $1`,
      [old.id],
    );
    expect(movs).toHaveLength(0);

    // Running the email worker does not create an email record for it.
    await processDueCountEmails({ now: new Date(Date.now() + 60 * 60 * 1000) });
    const { rows: emails } = await pool.query(`SELECT 1 FROM email_log WHERE session_id = $1`, [old.id]);
    expect(emails).toHaveLength(0);

    // Historial lists it with its status.
    const hist = await agent.get('/api/stock/counts/sessions?status=cerrado,abandonado');
    expect(hist.status).toBe(200);
    const row = hist.body.sessions.find((s) => s.id === old.id);
    expect(row?.status).toBe('abandonado');
  });

  it('refuses to abandon a session started today', async () => {
    const agent = await login('open-days-today@example.com', 'user');
    const started = await agent.post('/api/stock/counts/sessions').send({});
    expect(started.status).toBe(201);
    const res = await agent.post(`/api/stock/counts/sessions/${started.body.session.id}/abandon`).send({});
    expect(res.status).toBe(409);
    expect(res.body.error).toBe('Este conteo es de hoy: sigue con él');
    const { rows } = await pool.query(`SELECT status FROM count_sessions WHERE id = $1`, [
      started.body.session.id,
    ]);
    expect(rows[0].status).toBe('abierto');
  });

  it('due scope uses the session date: yesterday\'s weekly product is required, today\'s is not', async () => {
    const agent = await login('open-days-scope@example.com', 'user');
    const { rows: emp } = await pool.query(
      `INSERT INTO employees (name) VALUES ('Ana Open Days') RETURNING id`,
    );
    const old = await openSessionDaysAgo(1);
    const yesterdayWd = madridWeekday(new Date(old.started_at));
    const todayWd = madridWeekday();
    const weeklyYesterday = await seedProduct('Semanal ayer', 'weekly', yesterdayWd);
    const weeklyToday = await seedProduct('Semanal hoy', 'weekly', todayWd);

    // Everything due yesterday except the weekly-yesterday product: submit must refuse.
    await confirmDue(agent, old.id, yesterdayWd, [weeklyYesterday]);
    const blocked = await agent
      .post(`/api/stock/counts/sessions/${old.id}/submit`)
      .send({ employeeId: emp[0].id });
    expect(blocked.status).toBe(400);
    expect(blocked.body.error).toBe('Faltan productos por revisar y confirmar');

    // Confirm it; today's weekly product stays uncounted and is not required.
    await confirmDue(agent, old.id, yesterdayWd);
    const { rows: todayLine } = await pool.query(
      `SELECT 1 FROM count_lines WHERE session_id = $1 AND product_id = $2`,
      [old.id, weeklyToday],
    );
    expect(todayLine).toHaveLength(0);
    const sent = await agent
      .post(`/api/stock/counts/sessions/${old.id}/submit`)
      .send({ employeeId: emp[0].id });
    expect(sent.status).toBe(200);
    expect(sent.body.session.status).toBe('cerrado');
  });
});
