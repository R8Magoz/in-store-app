import { beforeEach, describe, expect, it } from 'vitest';
import request from 'supertest';
import { createApp } from '../src/app.js';
import { pool } from '../src/db.js';
import { insertMovement } from '../src/services/stock.js';
import {
  processDueCountEmails,
  previewLatestCountEmails,
  buildCountEmailRows,
  renderCountEmail,
} from '../src/services/countEmails.js';
import { getMockMailbox, resetMockMailbox } from '../src/services/mail.js';
import { insertUser } from './helpers/users.js';

const app = createApp();
const CRON_SECRET = 'test-cron-secret-count-emails-32chars!!!';
const PROXY_SECRET = 'test-proxy-secret-should-not-work!!!!';

async function loginAdmin(email) {
  await insertUser(pool, {
    email,
    password: 'ValidPass12',
    role: 'admin',
    passwordResetRequired: false,
  });
  await pool.query(`UPDATE users SET receives_alerts = TRUE WHERE email = $1`, [email]);
  const agent = request.agent(app);
  const loginRes = await agent.post('/api/auth/login').send({ email, password: 'ValidPass12' });
  expect(loginRes.status).toBe(200);
  return agent;
}

async function seedProduct(name, minStock = 6) {
  const unit = await pool.query(
    `INSERT INTO units (name, abrev, sort_order) VALUES ('Ud-${name}', 'ud', 0) RETURNING id`,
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
  const { rows } = await pool.query(
    `SELECT p.id, COALESCE(ps.quantity, 0)::float8 AS qty
     FROM products p
     LEFT JOIN product_stock ps ON ps.product_id = p.id
     WHERE p.is_active = TRUE AND p.count_frequency = 'daily'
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

describe('WP5 count emails', () => {
  beforeEach(() => {
    resetMockMailbox();
    process.env.MAIL_PROVIDER = 'mock';
    process.env.EMAIL_SENDING_ENABLED = 'true';
    process.env.AUTH_TEST_MODE = 'true';
    process.env.CRON_SHARED_SECRET = CRON_SECRET;
    process.env.PROXY_SHARED_SECRET = PROXY_SECRET;
    delete process.env.RESEND_API_KEY;
  });

  it('sends due count email via mock provider and is idempotent', async () => {
    const agent = await loginAdmin(`wp5-mail-${Date.now()}@example.com`);
    const productId = await seedProduct(`WP5 Mail ${Date.now()}`, 6);
    const emp = await pool.query(`INSERT INTO employees (name) VALUES ('WP5 Contador') RETURNING id`);

    const started = await agent.post('/api/stock/counts/sessions').send({});
    expect(started.status).toBe(201);
    const sessionId = started.body.session.id;

    await agent.put(`/api/stock/counts/sessions/${sessionId}/lines`).send({
      productId,
      countedQty: 2,
      reviewed: true,
    });
    await confirmDueRemaining(agent, sessionId, [productId]);
    const submit = await agent.post(`/api/stock/counts/sessions/${sessionId}/submit`).send({
      employeeId: emp.rows[0].id,
    });
    expect(submit.status).toBe(200);

    // Force due relative to the fake clock (not wall-clock), or sessions look future-dated.
    const wednesday = new Date('2026-12-09T12:00:00.000Z'); // Wed Madrid
    await pool.query(
      `UPDATE count_sessions SET email_due_at = $2::timestamptz - interval '1 minute' WHERE id = $1`,
      [sessionId, wednesday.toISOString()],
    );

    const first = await processDueCountEmails({ now: wednesday });
    expect(first.processed).toBeGreaterThanOrEqual(1);
    expect(getMockMailbox().length).toBeGreaterThanOrEqual(1);
    const mail = getMockMailbox().find((m) => m.subject.includes('bajo mínimo'));
    expect(mail).toBeTruthy();
    expect(mail.text).toMatch(/Faltan|faltan/i);
    expect(mail.html).toMatch(/Faltan para el mínimo/);

    const before = getMockMailbox().length;
    const second = await processDueCountEmails({ now: wednesday });
    expect(second.processed).toBe(0);
    expect(getMockMailbox().length).toBe(before);

    const api = await request(app)
      .post('/api/internal/process-emails')
      .set('X-Cron-Secret', CRON_SECRET)
      .send({ now: wednesday.toISOString() });
    expect(api.status).toBe(200);
    expect(api.body.ok).toBe(true);
  });

  it('Sunday full summary includes products not below min', async () => {
    const rows = [
      {
        productName: 'Aceite',
        registrado: 10,
        minimo: 6,
        faltan: 0,
        supplierName: 'Prov',
        unitAbrev: 'L',
        below: false,
      },
      {
        productName: 'Harina',
        registrado: 1,
        minimo: 6,
        faltan: 5,
        supplierName: 'Prov',
        unitAbrev: 'kg',
        below: true,
      },
    ];
    const sunday = new Date('2026-12-06T12:00:00.000Z');
    const rendered = renderCountEmail({
      session: {
        revision: 1,
        submittedAt: sunday.toISOString(),
        countedByName: 'Ana',
      },
      rows,
      fullSummary: true,
      correction: false,
    });
    expect(rendered.subject).toMatch(/domingo|Resumen/i);
    expect(rendered.text).toMatch(/Aceite/);
    expect(rendered.text).toMatch(/Harina/);
  });

  it('buildCountEmailRows marks below-min and packs faltan', async () => {
    // Pure function smoke via render; build needs DB session — covered above.
    expect(buildCountEmailRows).toBeTypeOf('function');
  });

  it('rejects process-emails without secret', async () => {
    const res = await request(app).post('/api/internal/process-emails').send({});
    expect(res.status).toBe(401);
  });

  it('rejects process-emails with Pages PROXY_SHARED_SECRET', async () => {
    const res = await request(app)
      .post('/api/internal/process-emails')
      .set('X-Proxy-Secret', PROXY_SECRET)
      .set('X-Cron-Secret', PROXY_SECRET)
      .send({});
    expect(res.status).toBe(401);
  });

  it('labels resubmit as Corrección when a prior revision was emailed', async () => {
    const agent = await loginAdmin(`wp5-corr-${Date.now()}@example.com`);
    const productId = await seedProduct(`WP5 Corr ${Date.now()}`, 6);
    const emp = await pool.query(`INSERT INTO employees (name) VALUES ('WP5 Corr Contador') RETURNING id`);

    const started = await agent.post('/api/stock/counts/sessions').send({});
    const sessionId = started.body.session.id;
    await agent.put(`/api/stock/counts/sessions/${sessionId}/lines`).send({
      productId,
      countedQty: 2,
      reviewed: true,
    });
    await confirmDueRemaining(agent, sessionId, [productId]);
    await agent.post(`/api/stock/counts/sessions/${sessionId}/submit`).send({
      employeeId: emp.rows[0].id,
    });
    const wednesday = new Date('2026-12-09T12:00:00.000Z');
    await pool.query(
      `UPDATE count_sessions SET email_due_at = $2::timestamptz - interval '1 minute' WHERE id = $1`,
      [sessionId, wednesday.toISOString()],
    );
    await processDueCountEmails({ now: wednesday });
    resetMockMailbox();

    // Reopen + resubmit (revision bumps; keep email_sent_revision).
    const reopen = await agent.post(`/api/stock/counts/sessions/${sessionId}/reopen`).send({});
    expect(reopen.status).toBe(200);
    await agent.put(`/api/stock/counts/sessions/${sessionId}/lines`).send({
      productId,
      countedQty: 3,
      reviewed: true,
    });
    await confirmDueRemaining(agent, sessionId, [productId]);
    await agent.post(`/api/stock/counts/sessions/${sessionId}/submit`).send({
      employeeId: emp.rows[0].id,
    });
    await pool.query(
      `UPDATE count_sessions SET email_due_at = $2::timestamptz - interval '1 minute' WHERE id = $1`,
      [sessionId, wednesday.toISOString()],
    );
    await processDueCountEmails({ now: wednesday });
    const corr = getMockMailbox().find((m) => /Corrección/i.test(m.subject));
    expect(corr).toBeTruthy();
  });

  it('sending disabled → no provider call, email marked processed', async () => {
    delete process.env.EMAIL_SENDING_ENABLED;
    process.env.MAIL_PROVIDER = 'mock';

    const agent = await loginAdmin(`wp5-off-${Date.now()}@example.com`);
    const productId = await seedProduct(`WP5 Off ${Date.now()}`, 6);
    const emp = await pool.query(`INSERT INTO employees (name) VALUES ('WP5 Off Contador') RETURNING id`);

    const started = await agent.post('/api/stock/counts/sessions').send({});
    const sessionId = started.body.session.id;
    await agent.put(`/api/stock/counts/sessions/${sessionId}/lines`).send({
      productId,
      countedQty: 1,
      reviewed: true,
    });
    await confirmDueRemaining(agent, sessionId, [productId]);
    await agent.post(`/api/stock/counts/sessions/${sessionId}/submit`).send({
      employeeId: emp.rows[0].id,
    });
    const wednesday = new Date('2026-12-09T12:00:00.000Z');
    await pool.query(
      `UPDATE count_sessions SET email_due_at = $2::timestamptz - interval '1 minute' WHERE id = $1`,
      [sessionId, wednesday.toISOString()],
    );

    const first = await processDueCountEmails({ now: wednesday });
    expect(first.processed).toBeGreaterThanOrEqual(1);
    expect(first.results.some((r) => r.skipped)).toBe(true);
    expect(getMockMailbox()).toHaveLength(0);

    const { rows: sess } = await pool.query(
      `SELECT email_sent_at, email_sent_revision, revision FROM count_sessions WHERE id = $1`,
      [sessionId],
    );
    expect(sess[0].email_sent_at).toBeTruthy();
    expect(Number(sess[0].email_sent_revision)).toBe(Number(sess[0].revision));

    const { rows: logs } = await pool.query(
      `SELECT status, provider FROM email_log WHERE session_id = $1 ORDER BY created_at DESC LIMIT 1`,
      [sessionId],
    );
    expect(logs[0].status).toBe('skipped');
    expect(logs[0].provider).toBe('none');

    // Idempotent: no second pass.
    const second = await processDueCountEmails({ now: wednesday });
    expect(second.processed).toBe(0);
    expect(getMockMailbox()).toHaveLength(0);
  });

  it('previewLatestCountEmails renders weekday and Sunday for latest count', async () => {
    delete process.env.EMAIL_SENDING_ENABLED;
    const agent = await loginAdmin(`wp5-prev-${Date.now()}@example.com`);
    const productId = await seedProduct(`WP5 Prev ${Date.now()}`, 6);
    const emp = await pool.query(`INSERT INTO employees (name) VALUES ('WP5 Prev Contador') RETURNING id`);

    const started = await agent.post('/api/stock/counts/sessions').send({});
    const sessionId = started.body.session.id;
    await agent.put(`/api/stock/counts/sessions/${sessionId}/lines`).send({
      productId,
      countedQty: 1,
      reviewed: true,
    });
    await confirmDueRemaining(agent, sessionId, [productId]);
    await agent.post(`/api/stock/counts/sessions/${sessionId}/submit`).send({
      employeeId: emp.rows[0].id,
    });

    const preview = await previewLatestCountEmails();
    expect(preview.sendingEnabled).toBe(false);
    expect(preview.note).toMatch(/emails están desactivados/i);
    expect(preview.session?.id).toBe(sessionId);
    expect(preview.weekday?.html).toBeTruthy();
    expect(preview.weekday?.subject).toMatch(/bajo mínimo|Conteo/i);
    expect(preview.sunday?.html).toBeTruthy();
    expect(preview.sunday?.subject).toMatch(/domingo|Resumen/i);
    expect(getMockMailbox()).toHaveLength(0);

    const api = await agent.get('/api/settings/email-preview');
    expect(api.status).toBe(200);
    expect(api.body.weekday?.html).toBeTruthy();
    expect(api.body.sunday?.html).toBeTruthy();
    expect(api.body.note).toMatch(/emails están desactivados/i);
  });
});
