import { describe, expect, it } from 'vitest';
import request from 'supertest';
import { createApp } from '../src/app.js';
import { pool } from '../src/db.js';
import { processDueCountEmails } from '../src/services/countEmails.js';
import { madridDayKey, madridIsoWeekday } from '../src/services/stock.js';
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

async function seedProduct(name, compulsoryDays = [1, 2, 3, 4, 5, 6, 7]) {
  const unit = await pool.query(
    `INSERT INTO units (name, abrev, sort_order) VALUES ($1, 'ud', 0) RETURNING id`,
    [`Unidades-${name}`],
  );
  const { rows } = await pool.query(
    `INSERT INTO products (name, unit_base_id, min_stock, target_stock, compulsory_days, count_order)
     VALUES ($1, $2, 0, 0, $3, 0) RETURNING id`,
    [name, unit.rows[0].id, compulsoryDays],
  );
  return rows[0].id;
}

/** Confirm every product compulsory on ISO `weekday`, except `skipIds`. */
async function confirmDue(agent, sessionId, weekday, skipIds = []) {
  const { rows } = await pool.query(
    `SELECT p.id FROM products p
     WHERE p.is_active = TRUE
       AND $1::smallint = ANY (p.compulsory_days)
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
    await seedProduct('Diario open-days');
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
    expect(res.body.previous.status).toBe('abandonado');
    expect(res.body.discarded).toEqual([]);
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
    const yesterdayWd = madridIsoWeekday(new Date(old.started_at));
    const todayWd = madridIsoWeekday();
    const weeklyYesterday = await seedProduct('Semanal ayer', [yesterdayWd]);
    const weeklyToday = await seedProduct('Semanal hoy', [todayWd]);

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

  it('sent, reopened and left open overnight: confirm, close back as sent, store unsent corrections, admin applies one, no email', async () => {
    // No send times: only a count's own email (late or correction) could go out, and none should.
    await pool.query(
      `UPDATE app_settings SET daily_email_slots = '{"1":[],"2":[],"3":[],"4":[],"5":[],"6":[],"7":[]}'::jsonb WHERE id = 1`,
    );
    const agent = await login('open-days-reopened@example.com', 'user');
    const admin = await login('open-days-reopened-admin@example.com', 'admin');
    const harina = await seedProduct('Harina reabierto');
    const sal = await seedProduct('Sal reabierto');
    const azucar = await seedProduct('Azúcar reabierto');

    // Sent yesterday (revision 1, email already sent), then reopened and corrected but not re-sent.
    const { rows: sess } = await pool.query(
      `INSERT INTO count_sessions (status, started_at, submitted_at, revision, email_due_at,
                                   email_sent_at, email_sent_revision, counted_by_name)
       VALUES ('abierto', now() - interval '1 day', now() - interval '23 hours', 1,
               now() - interval '23 hours', now() - interval '22 hours', 1, 'Ana')
       RETURNING id, submitted_at`,
    );
    const sessionId = sess[0].id;
    for (const [productId, sent, now] of [[harina, 2, 4], [sal, 2, 3], [azucar, 5, 5]]) {
      await pool.query(
        `INSERT INTO count_lines (session_id, product_id, counted_qty, submitted_qty, reviewed, reviewed_at)
         VALUES ($1, $2, $3, $4, TRUE, now())`,
        [sessionId, productId, now, sent],
      );
    }

    // The notice data lists the two unsent corrections.
    const open = await agent.get('/api/stock/counts/sessions/open');
    expect(open.body.session.isPreviousDay).toBe(true);
    expect(open.body.session.unsentCorrections).toEqual([
      expect.objectContaining({ productName: 'Harina reabierto', sentQty: 2, newQty: 4 }),
      expect.objectContaining({ productName: 'Sal reabierto', sentQty: 2, newQty: 3 }),
    ]);

    // Without confirmation it is refused and nothing changes.
    const unconfirmed = await agent.post(`/api/stock/counts/sessions/${sessionId}/abandon`).send({});
    expect(unconfirmed.status).toBe(409);
    expect(unconfirmed.body.error).toBe('Confirma que quieres descartar las correcciones sin enviar');

    // "Descartar y empezar el de hoy".
    const res = await agent
      .post(`/api/stock/counts/sessions/${sessionId}/abandon`)
      .send({ discardCorrections: true });
    expect(res.status).toBe(201);
    expect(res.body.previous.status).toBe('cerrado');
    expect(res.body.discarded).toHaveLength(2);
    expect(madridDayKey(res.body.session.startedAt)).toBe(madridDayKey());

    // Back as sent with the sent values; revision unchanged; no movements.
    const { rows: after } = await pool.query(
      `SELECT status, revision, closed_at, submitted_at FROM count_sessions WHERE id = $1`,
      [sessionId],
    );
    expect(after[0].status).toBe('cerrado');
    expect(after[0].revision).toBe(1);
    expect(after[0].closed_at.toISOString()).toBe(after[0].submitted_at.toISOString());
    const { rows: lines } = await pool.query(
      `SELECT product_id, counted_qty::float8 AS q, submitted_qty::float8 AS s FROM count_lines WHERE session_id = $1`,
      [sessionId],
    );
    for (const l of lines) expect(l.q).toBe(l.s);
    const movs = await pool.query(`SELECT 1 FROM stock_movements WHERE ref_id = $1`, [sessionId]);
    expect(movs.rows).toHaveLength(0);

    // No email, even after running the worker.
    await processDueCountEmails({ now: new Date(Date.now() + 60 * 60 * 1000) });
    const emails = await pool.query(`SELECT 1 FROM email_log WHERE session_id = $1`, [sessionId]);
    expect(emails.rows).toHaveLength(0);

    // Historial detail: "Correcciones no enviadas".
    const detail = await agent.get(`/api/stock/counts/sessions/${sessionId}`);
    expect(detail.body.discardedCorrections).toEqual([
      expect.objectContaining({ productName: 'Harina reabierto', sentQty: 2, discardedQty: 4, appliedAt: null }),
      expect.objectContaining({ productName: 'Sal reabierto', sentQty: 2, discardedQty: 3, appliedAt: null }),
    ]);
    const harinaDc = detail.body.discardedCorrections[0];
    const applyPath = `/api/stock/counts/sessions/${sessionId}/discarded-corrections/${harinaDc.id}/apply`;

    // Only an admin can apply.
    expect((await agent.post(applyPath).send({})).status).toBe(403);
    const applied = await admin.post(applyPath).send({});
    expect(applied.status).toBe(200);
    expect(applied.body.correction).toMatchObject({ oldQty: 2, newQty: 4 });
    expect(applied.body.movement.quantity).toBe(2);
    const { rows: harinaLine } = await pool.query(
      `SELECT counted_qty::float8 AS q, submitted_qty::float8 AS s FROM count_lines
       WHERE session_id = $1 AND product_id = $2`,
      [sessionId, harina],
    );
    expect(harinaLine[0]).toEqual({ q: 4, s: 4 });
    const again = await admin.post(applyPath).send({});
    expect(again.status).toBe(409);
    expect(again.body.error).toBe('Esta corrección ya está aplicada');

    // Still no email after applying.
    await processDueCountEmails({ now: new Date(Date.now() + 60 * 60 * 1000) });
    const emails2 = await pool.query(`SELECT 1 FROM email_log WHERE session_id = $1`, [sessionId]);
    expect(emails2.rows).toHaveLength(0);
  });
});
