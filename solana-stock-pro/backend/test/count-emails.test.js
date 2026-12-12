import { beforeEach, describe, expect, it } from 'vitest';
import request from 'supertest';
import { createApp } from '../src/app.js';
import { pool } from '../src/db.js';
import { processDueCountEmails, previewLatestCountEmails } from '../src/services/countEmails.js';
import { getMockMailbox, resetMockMailbox } from '../src/services/mail.js';
import { insertUser } from './helpers/users.js';

const app = createApp();

async function resetDailyEmailSettings() {
  await pool.query(
    `UPDATE app_settings SET notify_emails = '{}', daily_email_enabled = TRUE,
       daily_email_slots = DEFAULT WHERE id = 1`,
  );
}

beforeEach(resetDailyEmailSettings);
const CRON_SECRET = 'test-cron-secret-count-emails-32chars!!!';
const PROXY_SECRET = 'test-proxy-secret-should-not-work!!!!';

// jueves 10 de diciembre de 2026; Madrid is UTC+1. Default time 22:00 Madrid = 21:00 UTC.
const STARTED = '2026-12-10T19:30:00.000Z';
const SUBMITTED = '2026-12-10T20:48:00.000Z'; // 21:48 Madrid
const AT_TIME = new Date('2026-12-10T21:00:00.000Z');

async function agentFor(role, email) {
  await insertUser(pool, { email, password: 'ValidPass12', role, passwordResetRequired: false });
  const agent = request.agent(app);
  const login = await agent.post('/api/auth/login').send({ email, password: 'ValidPass12' });
  expect(login.status).toBe(200);
  return agent;
}

async function setRecipients(emails) {
  await pool.query(`UPDATE app_settings SET notify_emails = $1 WHERE id = 1`, [emails]);
}

async function product(name, minStock, maxStock = null) {
  const unit = await pool.query(
    `INSERT INTO units (name, abrev) VALUES ($1, 'kg') RETURNING id`,
    [`Kilos ${name} ${Math.random().toString(36).slice(2, 8)}`],
  );
  const { rows } = await pool.query(
    `INSERT INTO products (name, unit_base_id, min_stock, max_stock) VALUES ($1, $2, $3, $4) RETURNING id`,
    [name, unit.rows[0].id, minStock, maxStock],
  );
  return rows[0].id;
}

/** A closed, sent count with fixed Madrid times. */
async function closedCount(lines, { startedAt = STARTED, submittedAt = SUBMITTED, by = 'Ana' } = {}) {
  const { rows } = await pool.query(
    `INSERT INTO count_sessions (status, started_at, closed_at, submitted_at, email_due_at, counted_by_name, revision)
     VALUES ('cerrado', $1, $2, $2, $2::timestamptz + interval '15 minutes', $3, 1) RETURNING id`,
    [startedAt, submittedAt, by],
  );
  for (const [productId, qty] of lines) {
    await pool.query(
      `INSERT INTO count_lines (session_id, product_id, counted_qty, reviewed) VALUES ($1, $2, $3, TRUE)`,
      [rows[0].id, productId, qty],
    );
  }
  return rows[0].id;
}

describe('daily email processing', () => {
  beforeEach(() => {
    resetMockMailbox();
    process.env.MAIL_PROVIDER = 'mock';
    process.env.EMAIL_SENDING_ENABLED = 'true';
    process.env.AUTH_TEST_MODE = 'true';
    process.env.CRON_SHARED_SECRET = CRON_SECRET;
    process.env.PROXY_SHARED_SECRET = PROXY_SECRET;
    delete process.env.RESEND_API_KEY;
  });

  it('sends a count closed before the time at that time, once', async () => {
    await setRecipients(['marc@solana.example', 'sergio@solana.example']);
    const harina = await product('Harina de fuerza', 10);
    const fresa = await product('Fresa deshidratada', 1, 3);
    await closedCount([[harina, 4], [fresa, 5]]);

    expect((await processDueCountEmails({ now: new Date('2026-12-10T20:59:00.000Z') })).processed).toBe(0);
    const first = await processDueCountEmails({ now: AT_TIME });
    expect(first.processed).toBe(1);

    const mail = getMockMailbox()[0];
    expect(mail.to).toEqual(['marc@solana.example', 'sergio@solana.example']);
    expect(mail.subject).toBe('Conteo del jueves 10 de diciembre: 1 en rotura, 0 pedidos pendientes');
    expect(mail.text).toMatch(/Enviado a las 21:48 por Ana\. 2 productos contados: 1 en rotura y 1 por encima del máximo\./);
    expect(mail.text).toMatch(/En rotura: Harina de fuerza/);
    expect(mail.text).toMatch(/Por encima del máximo: Fresa deshidratada/);
    expect(mail.html).toMatch(/Abrir Control de stock/);
    expect(mail.html).toContain('/admin/control');

    expect((await processDueCountEmails({ now: AT_TIME })).processed).toBe(0);
    expect(getMockMailbox()).toHaveLength(1);
  });

  it('a count closed after the time goes out 15 minutes later', async () => {
    await setRecipients(['marc@solana.example']);
    const harina = await product('Harina', 10);
    await closedCount([[harina, 4]], { submittedAt: '2026-12-10T21:12:00.000Z' });
    expect((await processDueCountEmails({ now: new Date('2026-12-10T21:26:00.000Z') })).processed).toBe(0);
    expect((await processDueCountEmails({ now: new Date('2026-12-10T21:27:00.000Z') })).processed).toBe(1);
    const { rows } = await pool.query(`SELECT snapshot->>'reason' AS reason FROM email_log WHERE kind = 'count_summary'`);
    expect(rows[0].reason).toBe('tarde');
  });

  it('a correction after the email was sent gets a correction email', async () => {
    await setRecipients(['marc@solana.example']);
    const harina = await product('Harina', 10);
    const id = await closedCount([[harina, 4]]);
    await processDueCountEmails({ now: AT_TIME });
    resetMockMailbox();

    await pool.query(
      `UPDATE count_sessions SET revision = 2, submitted_at = '2026-12-10T21:30:00Z' WHERE id = $1`,
      [id],
    );
    await pool.query(`UPDATE count_lines SET counted_qty = 12 WHERE session_id = $1`, [id]);
    expect((await processDueCountEmails({ now: new Date('2026-12-10T21:44:00.000Z') })).processed).toBe(0);
    await processDueCountEmails({ now: new Date('2026-12-10T21:45:00.000Z') });
    const corr = getMockMailbox()[0];
    expect(corr.subject).toBe('Corrección del conteo del jueves 10 de diciembre: 0 en rotura, 0 pedidos pendientes');
    // The correction moved submitted_at past the time; that is not "no count".
    expect(getMockMailbox()).toHaveLength(1);
    expect((await pool.query(`SELECT 1 FROM email_log WHERE kind = 'no_count'`)).rows).toHaveLength(0);
  });

  it('several counts before the time: one email with the latest', async () => {
    await setRecipients(['marc@solana.example']);
    const harina = await product('Harina', 10);
    await closedCount([[harina, 4]], { submittedAt: '2026-12-10T18:00:00.000Z', by: 'Ana' });
    await closedCount([[harina, 3]], { submittedAt: '2026-12-10T20:00:00.000Z', by: 'Luis' });
    await processDueCountEmails({ now: AT_TIME });
    expect(getMockMailbox()).toHaveLength(1);
    expect(getMockMailbox()[0].text).toMatch(/por Luis/);
  });

  it('no count by the time: one short email per day, with the open count', async () => {
    await setRecipients(['marc@solana.example']);
    const admin = await agentFor('admin', 'nocount-admin@example.com');
    const started = await admin.post('/api/stock/counts/sessions').send({});
    expect(started.status).toBe(201);
    // Started at 20:05 Madrid by the admin, nothing saved yet.
    await pool.query(`UPDATE count_sessions SET started_at = '2026-12-10T19:05:00Z' WHERE id = $1`, [
      started.body.session.id,
    ]);
    await product('Harina', 10);

    const now = new Date('2026-12-10T21:05:00.000Z');
    await processDueCountEmails({ now });
    await processDueCountEmails({ now: new Date('2026-12-10T21:10:00.000Z') });
    const { rows } = await pool.query(`SELECT status, snapshot FROM email_log WHERE kind = 'no_count'`);
    expect(rows).toHaveLength(1);
    expect(getMockMailbox()).toHaveLength(1);
    expect(getMockMailbox()[0].subject).toBe('Hoy no se ha enviado el conteo');
    expect(getMockMailbox()[0].text).toMatch(/Conteo sin enviar: empezado a las 20:05( por [^,]+)?, 0 de 1 productos\./);
  });

  it('stores a snapshot even with delivery off, and lists it for Ajustes', async () => {
    delete process.env.EMAIL_SENDING_ENABLED;
    await setRecipients(['marc@solana.example']);
    const harina = await product('Harina', 10);
    await product('Croissant', 0);
    // A supplier you order from (preferred for an active product) with nothing to order.
    const croissant = (await pool.query(`SELECT id FROM products WHERE name = 'Croissant'`)).rows[0].id;
    const nomad = await pool.query(`INSERT INTO suppliers (name, delivery_days) VALUES ('Nomad Coffee', '{1}') RETURNING id`);
    await pool.query(`INSERT INTO suppliers (name) VALUES ('Sin productos')`);
    await pool.query(
      `INSERT INTO product_suppliers (product_id, supplier_id, conversion_to_base, is_preferred) VALUES ($1, $2, 1, TRUE)`,
      [croissant, nomad.rows[0].id],
    );
    const asentador = await pool.query(
      `INSERT INTO suppliers (name, delivery_days, lead_days, cutoff_time, order_method, min_order)
       VALUES ('Asentador', '{1,2,3,4,5,6,7}', 1, '12:00', 'portal', '60 kg') RETURNING id`,
    );
    await pool.query(
      `INSERT INTO product_suppliers (product_id, supplier_id, conversion_to_base, is_preferred) VALUES ($1, $2, 1, TRUE)`,
      [harina, asentador.rows[0].id],
    );
    await closedCount([[harina, 4]]);

    const out = await processDueCountEmails({ now: AT_TIME });
    expect(out.processed).toBe(1);
    expect(getMockMailbox()).toHaveLength(0);

    const { rows } = await pool.query(`SELECT id, status, provider, snapshot FROM email_log`);
    expect(rows).toHaveLength(1);
    expect(rows[0].status).toBe('skipped');
    expect(rows[0].provider).toBe('none');
    const snap = rows[0].snapshot;
    expect(snap.subject).toMatch(/^Conteo del jueves 10 de diciembre/);
    expect(snap.recipients).toEqual(['marc@solana.example']);
    expect(snap.builtAt).toBe(AT_TIME.toISOString());
    expect(snap.html).toMatch(/<table/);
    expect(snap.text).toMatch(/Próximos: Nomad Coffee \(domingo 13 antes de las 12:00\), nada que pedir\./);
    // The Panel's suggestion: no use data yet, so top up to the minimum.
    expect(snap.content.suppliers).toEqual([
      {
        name: 'Asentador',
        lastHecho: null,
        deadline: 'Pedir antes del viernes 11 a las 12:00. Entrega el sábado 12.',
        how: 'Pedido por su portal. Otras condiciones: 60 kg.',
        lines: [{ product: 'Harina', stock: '4 kg', pedir: '6 kg' }],
      },
    ]);
    expect(snap.subject).toBe('Conteo del jueves 10 de diciembre: 1 en rotura, 1 pedido pendiente');
    expect(snap.html).toMatch(/\/admin\/control"/);

    const admin = await agentFor('admin', 'snap-admin@example.com');
    const list = await admin.get('/api/settings/daily-email/envios');
    expect(list.status).toBe(200);
    expect(list.body.envios[0]).toMatchObject({ status: 'skipped', reason: 'hora', day: '2026-12-10' });
    const one = await admin.get(`/api/settings/daily-email/envios/${rows[0].id}`);
    expect(one.status).toBe(200);
    expect(one.body.envio.snapshot.html).toBe(snap.html);
    expect((await admin.get('/api/settings/daily-email/envios/nope')).status).toBe(404);
  });

  it('switch off or Sin email: nothing is built or sent', async () => {
    await setRecipients(['marc@solana.example']);
    const harina = await product('Harina', 10);
    await closedCount([[harina, 4]]);
    await pool.query(`UPDATE app_settings SET daily_email_enabled = FALSE WHERE id = 1`);
    await processDueCountEmails({ now: AT_TIME });
    await pool.query(
      `UPDATE app_settings SET daily_email_enabled = TRUE,
         daily_email_slots = jsonb_set(daily_email_slots, '{4}', '[]') WHERE id = 1`,
    );
    await processDueCountEmails({ now: AT_TIME });
    expect(getMockMailbox()).toHaveLength(0);
    expect((await pool.query(`SELECT 1 FROM email_log`)).rows).toHaveLength(0);
  });

  it('preview renders the daily email for the latest count without sending', async () => {
    delete process.env.EMAIL_SENDING_ENABLED;
    const harina = await product('Harina', 10);
    const id = await closedCount([[harina, 4]]);
    const preview = await previewLatestCountEmails();
    expect(preview.sendingEnabled).toBe(false);
    expect(preview.session.id).toBe(id);
    expect(preview.email.subject).toMatch(/^Conteo del jueves 10 de diciembre/);
    expect(getMockMailbox()).toHaveLength(0);
  });

  it('several send times: the first always sends, then "Sin cambios" until something new, never twice', async () => {
    await setRecipients(['marc@solana.example']);
    // Jueves: 06:00, 10:00 and 22:00 Madrid (05:00, 09:00 and 21:00 UTC).
    await pool.query(
      `UPDATE app_settings SET daily_email_slots = jsonb_set(daily_email_slots, '{4}', '["06:00","10:00","22:00"]') WHERE id = 1`,
    );
    const harina = await product('Harina', 10);
    // Wednesday night's count.
    await closedCount([[harina, 4]], { startedAt: '2026-12-09T20:00:00Z', submittedAt: '2026-12-09T20:40:00Z', by: 'Ana' });
    await pool.query(`UPDATE count_sessions SET email_sent_revision = 1`);

    // 06:00: the first send time always sends, with the latest count (Wednesday's).
    await processDueCountEmails({ now: new Date('2026-12-10T05:00:00Z') });
    expect(getMockMailbox()).toHaveLength(1);
    expect(getMockMailbox()[0].subject).toMatch(/^Conteo del miércoles 9 de diciembre/);
    // The same send time again, also from two calls at once: never twice.
    await Promise.all([
      processDueCountEmails({ now: new Date('2026-12-10T05:05:00Z') }),
      processDueCountEmails({ now: new Date('2026-12-10T05:05:00Z') }),
    ]);
    expect(getMockMailbox()).toHaveLength(1);

    // 10:00: nothing new since 06:00, so no email, logged as "Sin cambios".
    await processDueCountEmails({ now: new Date('2026-12-10T09:00:00Z') });
    expect(getMockMailbox()).toHaveLength(1);
    const { rows: unchanged } = await pool.query(`SELECT status, subject FROM email_log WHERE status = 'unchanged'`);
    expect(unchanged).toEqual([{ status: 'unchanged', subject: 'Sin cambios' }]);
    const admin = await agentFor('admin', 'slots-admin@example.com');
    const list = await admin.get('/api/settings/daily-email/envios');
    expect(list.body.envios[0]).toMatchObject({ status: 'unchanged', reason: 'sin_cambios' });

    // Thursday's count before 22:00: the last send time carries it.
    await closedCount([[harina, 12]], { startedAt: '2026-12-10T19:30:00Z', submittedAt: '2026-12-10T20:48:00Z', by: 'Luis' });
    const out = await processDueCountEmails({ now: new Date('2026-12-10T21:00:00Z') });
    expect(out.processed).toBe(1);
    expect(getMockMailbox()).toHaveLength(2);
    expect(getMockMailbox()[1].subject).toMatch(/^Conteo del jueves 10 de diciembre/);
    const { rows: slots } = await pool.query(`SELECT count(*)::int AS n FROM email_log WHERE slot_at IS NOT NULL`);
    expect(slots[0].n).toBe(3);
  });

  it('a send time after a midday count carries it, named "mediodía"', async () => {
    await setRecipients(['marc@solana.example']);
    await pool.query(
      `UPDATE app_settings SET daily_email_slots = jsonb_set(daily_email_slots, '{4}', '["16:00","22:00"]') WHERE id = 1`,
    );
    const harina = await product('Harina', 10);
    const id = await closedCount([[harina, 4]], { startedAt: '2026-12-10T13:30:00Z', submittedAt: '2026-12-10T14:47:00Z' });
    await pool.query(`UPDATE count_sessions SET turno = 'mediodia', email_due_at = NULL WHERE id = $1`, [id]);
    await processDueCountEmails({ now: new Date('2026-12-10T15:00:00Z') });
    expect(getMockMailbox()[0].subject).toMatch(/^Conteo de mediodía del jueves 10 de diciembre/);
    // At 22:00 there is no night count: "no se ha enviado el conteo", with the midday line.
    await processDueCountEmails({ now: new Date('2026-12-10T21:00:00Z') });
    expect(getMockMailbox()).toHaveLength(2);
    expect(getMockMailbox()[1].subject).toBe('Hoy no se ha enviado el conteo');
  });

  it('cron endpoint: works with the cron secret only', async () => {
    const ok = await request(app)
      .post('/api/internal/process-emails')
      .set('X-Cron-Secret', CRON_SECRET)
      .send({ now: AT_TIME.toISOString() });
    expect(ok.status).toBe(200);
    expect(ok.body.ok).toBe(true);
    expect((await request(app).post('/api/internal/process-emails').send({})).status).toBe(401);
    const proxy = await request(app)
      .post('/api/internal/process-emails')
      .set('X-Proxy-Secret', PROXY_SECRET)
      .set('X-Cron-Secret', PROXY_SECRET)
      .send({});
    expect(proxy.status).toBe(401);
  });
});

describe('daily email settings API', () => {
  const body = (over = {}) => ({
    enabled: true,
    recipients: ['marc@solana.example'],
    slots: { 1: ['06:00', '10:00', '22:00'], 2: ['22:00'], 3: ['22:00'], 4: ['22:00'], 5: ['22:00'], 6: ['22:00'], 7: [] },
    ...over,
  });

  it('admins read and save the switch, recipients and times', async () => {
    const admin = await agentFor('admin', 'daily-admin@example.com');
    const initial = await admin.get('/api/settings/daily-email');
    expect(initial.status).toBe(200);
    expect(initial.body.dailyEmail).toMatchObject({ enabled: true, recipients: [] });
    expect(initial.body.dailyEmail.slots['1']).toEqual(['22:00']);

    const saved = await admin.put('/api/settings/daily-email').send(body({ recipients: [' Marc@Solana.example '] }));
    expect(saved.status).toBe(200);
    expect(saved.body.dailyEmail).toEqual({
      enabled: true,
      recipients: ['marc@solana.example'],
      slots: body().slots,
    });
  });

  it('only admins can change them', async () => {
    const shop = await agentFor('user', 'daily-shop@example.com');
    expect((await shop.get('/api/settings/daily-email')).status).toBe(403);
    expect((await shop.put('/api/settings/daily-email').send(body())).status).toBe(403);
    expect((await shop.get('/api/settings/daily-email/envios')).status).toBe(403);
  });

  it('refuses invalid or duplicate addresses, more than 10, and invalid, repeated or more than 24 times', async () => {
    const admin = await agentFor('admin', 'daily-admin2@example.com');
    const put = (b) => admin.put('/api/settings/daily-email').send(b);

    const bad = await put(body({ recipients: ['marc@solana'] }));
    expect(bad.status).toBe(400);
    expect(bad.body.error).toBe('El email “marc@solana” no es válido');

    const dup = await put(body({ recipients: ['a@b.es', 'A@b.es'] }));
    expect(dup.body.error).toBe('El email “a@b.es” ya está en la lista');

    const many = Array.from({ length: 11 }, (_, i) => `p${i}@solana.example`);
    expect((await put(body({ recipients: many }))).body.error).toBe('Como máximo 10 destinatarios');

    const odd = await put(body({ slots: { ...body().slots, 1: ['22:10'] } }));
    expect(odd.status).toBe(400);
    expect(odd.body.error).toBe('Las horas de envío no son válidas');
    expect((await put(body({ slots: { 1: ['22:00'] } }))).status).toBe(400);
    expect((await put(body({ slots: { ...body().slots, 1: ['22:00', '22:00'] } }))).status).toBe(400);
    const tooMany = Array.from({ length: 25 }, (_, i) => `${String(i % 24).padStart(2, '0')}:${i < 24 ? '00' : '15'}`);
    expect((await put(body({ slots: { ...body().slots, 1: tooMany } }))).status).toBe(400);
    expect((await put(body({ enabled: 'sí' }))).status).toBe(400);
  });
});

describe('daily email markup', () => {
  it('keeps each number with its unit, so Pedir can wrap on a phone', async () => {
    const { keepQtyTogether } = await import('../src/services/dailyEmail.js');
    expect(keepQtyTogether('10 Tarrinas de 500 g')).toBe('10 Tarrinas de 500 g');
    expect(keepQtyTogether('1,5 kg')).toBe('1,5 kg');
  });
});
