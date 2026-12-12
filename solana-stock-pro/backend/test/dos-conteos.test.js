import { beforeEach, describe, expect, it } from 'vitest';
import request from 'supertest';
import { createApp } from '../src/app.js';
import { pool } from '../src/db.js';
import { processDueCountEmails } from '../src/services/countEmails.js';
import { getMockMailbox, resetMockMailbox } from '../src/services/mail.js';
import { dailyUse, dayEndSeries, useIntervals } from '../src/services/panelRules.js';
import {
  canSendTurn,
  compulsoryForTurn,
  isTwoCountDay,
  nextTurn,
  turnForStart,
  turnHasCompulsory,
  validateConteosSettings,
} from '../src/services/turnos.js';
import { noCountMiddayLine } from '../src/services/dailyEmail.js';
import { insertUser } from './helpers/users.js';

const settings = (over = {}) => ({
  enabled: true,
  mediodiaDesde: '15:00',
  nocheDesde: '20:00',
  dias: [5, 6, 7],
  obligatoriosMediodia: false,
  ...over,
});

describe('two counts a day: the turn rules', () => {
  it('a two-count day is the switch on and the weekday selected', () => {
    expect(isTwoCountDay(settings(), 5)).toBe(true);
    expect(isTwoCountDay(settings(), 1)).toBe(false);
    expect(isTwoCountDay(settings({ enabled: false }), 5)).toBe(false);
  });

  it('which turn is next: midday, then night, then none', () => {
    expect(nextTurn([], null)).toBe('mediodia');
    expect(nextTurn(['mediodia'], null)).toBe('noche');
    expect(nextTurn([], 'mediodia')).toBe('noche');
    expect(nextTurn(['mediodia', 'noche'], null)).toBeNull();
  });

  it('the turn of a new count: none on a one-count day, the asked one on a two-count day', () => {
    expect(turnForStart(settings(), 1, null)).toEqual({ turno: null });
    expect(turnForStart(settings(), 1, 'noche').status).toBe(400);
    expect(turnForStart(settings(), 5, null).status).toBe(400);
    expect(turnForStart(settings(), 5, 'mediodia')).toEqual({ turno: 'mediodia' });
    expect(turnForStart(settings(), 5, 'mediodia', ['mediodia'])).toEqual({
      error: 'El conteo de mediodía de hoy ya está enviado',
      status: 409,
    });
  });

  it('compulsory per turn: none at midday with "Solo en el conteo de noche", both with "En los dos conteos"', () => {
    const tomate = { compulsoryDays: [5] };
    expect(compulsoryForTurn(tomate, 5, 'mediodia', settings())).toBe(false);
    expect(compulsoryForTurn(tomate, 5, 'noche', settings())).toBe(true);
    expect(compulsoryForTurn(tomate, 5, 'mediodia', settings({ obligatoriosMediodia: true }))).toBe(true);
    expect(compulsoryForTurn(tomate, 5, null, settings())).toBe(true);
    expect(compulsoryForTurn(tomate, 4, 'noche', settings())).toBe(false);
    expect(turnHasCompulsory(settings(), 'mediodia')).toBe(false);
  });

  it('one sent count per turn per day', () => {
    expect(canSendTurn('mediodia', [])).toBe(true);
    expect(canSendTurn('mediodia', ['mediodia'])).toBe(false);
    expect(canSendTurn('noche', ['mediodia'])).toBe(true);
    expect(canSendTurn(null, ['mediodia'])).toBe(true);
  });

  it('validates the settings', () => {
    expect(validateConteosSettings(settings()).settings).toEqual(settings());
    expect(validateConteosSettings(settings({ mediodiaDesde: '21:00' })).error).toBe(
      'El conteo de mediodía tiene que ser antes que el de noche',
    );
    expect(validateConteosSettings(settings({ dias: [] })).error).toBe('Elige al menos un día con dos conteos');
    expect(validateConteosSettings(settings({ nocheDesde: '25:00' })).error).toBe('Las horas no son válidas');
  });
});

describe('two counts a day: daily use (option A)', () => {
  it('a two-count day gives the same daily use as that day with only its night count', () => {
    const days = Array.from({ length: 12 }, (_, i) => `2026-12-${String(i + 1).padStart(2, '0')}`);
    // Night counts only: 100, 96, 92, … (4 a day).
    const nightOnly = days.map((day, i) => ({ day, qty: 100 - i * 4, turno: 'noche' }));
    // The same, plus a midday count on four of the days (half the day's use gone by then).
    const withMidday = [];
    for (const [i, pt] of nightOnly.entries()) {
      if (i % 3 === 1) withMidday.push({ day: pt.day, qty: pt.qty + 2, turno: 'mediodia' });
      withMidday.push(pt);
    }
    const last = days[days.length - 1];
    const expected = dailyUse(useIntervals(nightOnly), last);
    expect(expected).not.toBeNull();
    expect(dailyUse(useIntervals(dayEndSeries(withMidday)), last)).toEqual(expected);
    // Only the night counts are used: same intervals, one per day.
    expect(useIntervals(dayEndSeries(withMidday))).toEqual(useIntervals(nightOnly));
  });

  it('a day with only its midday count keeps that count', () => {
    const pts = dayEndSeries([
      { day: '2026-12-10', qty: 8, turno: 'mediodia' },
      { day: '2026-12-11', qty: 6, turno: 'mediodia' },
      { day: '2026-12-11', qty: 3, turno: 'noche' },
    ]);
    expect(pts.map((p) => p.qty)).toEqual([8, 3]);
  });
});

describe('two counts a day: sessions and email', () => {
  const app = createApp();

  beforeEach(() => {
    resetMockMailbox();
    process.env.MAIL_PROVIDER = 'mock';
    process.env.EMAIL_SENDING_ENABLED = 'true';
    process.env.AUTH_TEST_MODE = 'true';
  });

  async function admin() {
    await insertUser(pool, { email: 'dos-conteos@example.com', password: 'ValidPass12', role: 'admin', passwordResetRequired: false });
    const agent = request.agent(app);
    expect((await agent.post('/api/auth/login').send({ email: 'dos-conteos@example.com', password: 'ValidPass12' })).status).toBe(200);
    return agent;
  }

  it('turns, one sent count per turn, no email for midday, and the night-only "no count" email', async () => {
    const agent = await admin();
    const saved = await agent
      .put('/api/settings/conteos')
      .send({ ...settings(), dias: [1, 2, 3, 4, 5, 6, 7] });
    expect(saved.status).toBe(200);
    expect(saved.body.conteos.enabled).toBe(true);
    await pool.query(`UPDATE app_settings SET notify_emails = '{marc@solana.example}', daily_email_slots =
      '{"1":["00:00"],"2":["00:00"],"3":["00:00"],"4":["00:00"],"5":["00:00"],"6":["00:00"],"7":["00:00"]}'::jsonb WHERE id = 1`);
    const { rows: emp } = await pool.query(`INSERT INTO employees (name) VALUES ('Jordi') RETURNING id`);

    // A two-count day needs a turn.
    expect((await agent.post('/api/stock/counts/sessions').send({})).status).toBe(400);
    const midday = await agent.post('/api/stock/counts/sessions').send({ turno: 'mediodia' });
    expect(midday.status).toBe(201);
    expect(midday.body.session.turno).toBe('mediodia');
    const open = await agent.get('/api/stock/counts/sessions/open');
    expect(open.body.session).toMatchObject({ turno: 'mediodia', allOptional: true, dueCount: 0 });

    // Every product is optional at midday: it can be sent with nothing compulsory saved.
    await pool.query(
      `INSERT INTO units (name, abrev) VALUES ('Kilos dos conteos', 'kg');
       INSERT INTO products (name, unit_base_id, min_stock, compulsory_days)
       SELECT 'Tomate dos conteos', id, 8, '{1,2,3,4,5,6,7}' FROM units WHERE name = 'Kilos dos conteos'`,
    );
    const sent = await agent.post(`/api/stock/counts/sessions/${midday.body.session.id}/submit`).send({ employeeId: emp[0].id });
    expect(sent.status).toBe(200);
    expect(sent.body.session.emailDueAt).toBeNull();

    const today = await agent.get('/api/stock/counts/today');
    expect(today.body.today.twoCounts).toBe(true);
    expect(today.body.today.sent.map((s) => s.turno)).toEqual(['mediodia']);
    expect((await agent.post('/api/stock/counts/sessions').send({ turno: 'mediodia' })).status).toBe(409);

    // Only midday sent: the midday count sends nothing, the "no count" email says so.
    await processDueCountEmails({ now: new Date() });
    const mails = getMockMailbox();
    expect(mails).toHaveLength(1);
    expect(mails[0].subject).toBe('Hoy no se ha enviado el conteo');
    expect(mails[0].text).toMatch(/No se ha enviado el conteo de noche\. El de mediodía sí, a las \d{2}:\d{2}\./);

    // The night count is compulsory as usual.
    const night = await agent.post('/api/stock/counts/sessions').send({ turno: 'noche' });
    expect(night.status).toBe(201);
    const nightOpen = await agent.get('/api/stock/counts/sessions/open');
    expect(nightOpen.body.session).toMatchObject({ turno: 'noche', allOptional: false });
    expect(nightOpen.body.session.dueCount).toBeGreaterThanOrEqual(1);
  });

  it('the midday line of the "no count" email', () => {
    expect(noCountMiddayLine('15:47')).toBe('No se ha enviado el conteo de noche. El de mediodía sí, a las 15:47.');
  });
});
