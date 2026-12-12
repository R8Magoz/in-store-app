import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import request from 'supertest';
import { describe, expect, it } from 'vitest';
import { createApp } from '../src/app.js';
import { pool } from '../src/db.js';
import { seedCatalogue } from '../src/seedMenu.js';
import { insertUser } from './helpers/users.js';
import { runDemoSemana } from '../../scripts/demo-semana.mjs';

process.env.AUTH_TEST_MODE = 'true';
const app = createApp();
const here = path.dirname(fileURLToPath(import.meta.url));
const menu = JSON.parse(fs.readFileSync(path.join(here, '..', 'src', 'content', 'menu-v4.json'), 'utf8'));

/** Everything the demo writes or restores, so --remove can be compared with the start. */
async function snapshot() {
  const q = async (sql) => (await pool.query(sql)).rows;
  const counts = {};
  for (const t of ['count_sessions', 'count_lines', 'count_corrections', 'stock_movements', 'supplier_orders_done', 'email_log', 'employees']) {
    counts[t] = Number((await q(`SELECT COUNT(*) AS n FROM ${t}`))[0].n);
  }
  return {
    counts,
    sessions: await q(`SELECT id, status FROM count_sessions ORDER BY id`),
    products: await q(`SELECT id, min_stock::float8 AS min, max_stock::float8 AS max, img_url FROM products ORDER BY id`),
    suppliers: await q(
      `SELECT id, delivery_days, lead_days, cutoff_time::text AS cutoff, order_method, min_order FROM suppliers ORDER BY id`,
    ),
    stock: await q(`SELECT product_id, quantity::float8 AS q FROM product_stock ORDER BY product_id`),
  };
}

/** A fake Pexels that answers every search with one photo. */
const fakePexels = async (url) => ({
  ok: true,
  status: 200,
  json: async () => ({
    photos: [{
      photographer: 'Fotógrafa Prueba',
      url: 'https://www.pexels.com/photo/1/',
      src: { medium: `https://images.pexels.com/photos/1/demo.jpeg?q=${encodeURIComponent(new URL(url).searchParams.get('query'))}` },
    }],
  }),
});

describe('demo data (scripts/demo-semana.mjs)', () => {
  it('dry run writes nothing; --apply fills the Panel; --remove restores the start', async () => {
    await pool.query(`TRUNCATE products, families, units, suppliers RESTART IDENTITY CASCADE`);
    await seedCatalogue(null, menu);
    await insertUser(pool, { email: 'tienda-demo@example.com', password: 'ValidPass12', role: 'user', passwordResetRequired: false, fullName: 'Tienda' });
    await insertUser(pool, { email: 'admin-demo@example.com', password: 'ValidPass12', role: 'admin', passwordResetRequired: false, fullName: 'Marc Prueba' });
    const log = () => {};
    const now = new Date();

    // A real count sent an hour ago, inside the demo's window, with an odd Tomate value.
    const { rows: tomate } = await pool.query(`SELECT id FROM products WHERE name = 'Tomate'`);
    const sentAt = new Date(now.getTime() - 60 * 60000);
    const { rows: real } = await pool.query(
      `INSERT INTO count_sessions (status, started_at, closed_at, submitted_at, first_submitted_at, counted_by_name, revision)
       VALUES ('cerrado', $1, $2, $2, $2, 'Prueba Real', 1) RETURNING id`,
      [new Date(sentAt.getTime() - 20 * 60000), sentAt],
    );
    await pool.query(
      `INSERT INTO count_lines (session_id, product_id, counted_qty, submitted_qty, reviewed, reviewed_at)
       VALUES ($1, $2, 999, 999, TRUE, $3)`,
      [real[0].id, tomate[0].id, sentAt],
    );
    const start = await snapshot();

    // Dry run.
    const dry = await runDemoSemana(pool, { now, log });
    expect(dry.applied).toBe(false);
    expect(dry.plan.sessions).toHaveLength(35);
    const lines = [];
    await runDemoSemana(pool, { now, log: (l) => lines.push(l) });
    expect(lines.some((l) => l.includes('Prueba Real, 1 producto'))).toBe(true);
    expect(await snapshot()).toEqual(start);

    // Apply.
    const applied = await runDemoSemana(pool, { apply: true, now, log, pexelsKey: 'clave-prueba', fetchImpl: fakePexels });
    expect(applied.applied).toBe(true);
    expect(applied.photos).toBe(72);
    const after = await snapshot();
    expect(after.counts.count_sessions).toBe(37);
    expect(after.sessions.find((x) => x.id === real[0].id).status).toBe('cancelado');
    expect(after.counts.count_corrections).toBe(1);
    expect(after.counts.email_log).toBe(7);
    expect(after.counts.supplier_orders_done).toBeGreaterThanOrEqual(2);
    const { rows: marked } = await pool.query(`SELECT COUNT(*)::int AS n FROM count_sessions WHERE notes = 'demo'`);
    expect(marked[0].n).toBe(36);
    expect(after.products.every((p) => p.min > 0 && p.max > p.min && p.img_url?.startsWith('https://images.pexels.com/'))).toBe(true);

    // The Panel, as an admin sees it.
    const admin = request.agent(app);
    expect((await admin.post('/api/auth/login').send({ email: 'admin-demo@example.com', password: 'ValidPass12' })).status).toBe(200);
    const res = await admin.get('/api/panel');
    expect(res.status).toBe(200);
    const panel = res.body.panel;
    const figure = Object.fromEntries(panel.figures.map((f) => [f.status, f.count]));
    expect(figure.en_rotura).toBeGreaterThanOrEqual(4);
    expect(figure.casi_minimo).toBeGreaterThanOrEqual(2);
    expect(figure.encima_maximo).toBeGreaterThanOrEqual(1);
    expect(panel.pedidos.pending.length).toBeGreaterThan(0);
    expect(panel.pedidos.sinDias).toBe(2);
    // A suggestion from use: the stock is already at or above the minimum, so it is not a top-up.
    const rows = panel.pedidos.pending.flatMap((s) => s.rows);
    expect(rows.some((r) => r.usePerDayText && r.stock >= r.min)).toBe(true);
    expect(panel.tendencias.length).toBeGreaterThan(0);
    // Tendencias charts: at most 8 products in rotura, at most 5 in Uso por día de la semana, Lun to Dom each.
    expect(panel.rotura.length).toBeLessThanOrEqual(8);
    expect(panel.usoSemana.length).toBeGreaterThan(0);
    expect(panel.usoSemana.length).toBeLessThanOrEqual(5);
    expect(panel.usoSemana.every((r) => r.texts.length === 7)).toBe(true);
    expect(panel.recepcion.some((r) => r.kind === 'no_ha_llegado' && r.estado === 'No ha llegado' && r.productsText === 'Nada ha subido')).toBe(true);
    expect(panel.recepcion.some((r) => r.kind === 'recibido' && r.estado === 'Pedido marcado' && r.productsText.length > 0)).toBe(true);
    expect(panel.calendario.sinDias).toBeGreaterThanOrEqual(2);
    expect(panel.calendario.rows.length).toBeGreaterThan(0);
    expect(panel.registro.rows.length).toBeGreaterThan(0);
    // The real count is ignored while the demo is applied.
    expect(panel.summary.countText).not.toContain('Prueba Real');
    expect(panel.estado.rows.find((r) => r.name === 'Tomate')?.stock).not.toBe(999);
    // Correct products read "Correcto", the same word as the Conteo card.
    expect(panel.estado.rows.filter((r) => r.status === 'ok').every((r) => r.statusText === 'Correcto')).toBe(true);
    expect(panel.estado.rows.some((r) => r.status === 'ok')).toBe(true);

    // A second --apply is refused.
    const again = await runDemoSemana(pool, { apply: true, now, log });
    expect(again.alreadyApplied).toBe(true);

    // --remove without --apply changes nothing; with --apply it restores the start.
    await runDemoSemana(pool, { remove: true, log });
    expect((await snapshot()).counts).toEqual(after.counts);
    const removed = await runDemoSemana(pool, { remove: true, apply: true, log });
    expect(removed.removed).toBe(true);
    expect(await snapshot()).toEqual(start);
    // And the real count is back.
    const back = await admin.get('/api/panel');
    expect(back.body.panel.summary.countText).toContain('Prueba Real');
  }, 120000);
});
