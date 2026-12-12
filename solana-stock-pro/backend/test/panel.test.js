import { describe, expect, it } from 'vitest';
import request from 'supertest';
import { createApp } from '../src/app.js';
import { pool } from '../src/db.js';
import { insertUser } from './helpers/users.js';

const app = createApp();
process.env.AUTH_TEST_MODE = 'true';

async function agentFor(role, email, fullName = 'Marc Prueba') {
  await insertUser(pool, { email, password: 'ValidPass12', role, passwordResetRequired: false, fullName });
  const agent = request.agent(app);
  const login = await agent.post('/api/auth/login').send({ email, password: 'ValidPass12' });
  expect(login.status).toBe(200);
  return agent;
}

const ENDPOINTS = [
  ['get', '/api/panel'],
  ['post', '/api/panel/suppliers/00000000-0000-0000-0000-000000000000/hecho'],
  ['delete', '/api/panel/hecho/00000000-0000-0000-0000-000000000000'],
];

describe('Panel API', () => {
  it('answers on an empty database', async () => {
    const admin = await agentFor('admin', 'panel-empty@example.com');
    const res = await admin.get('/api/panel');
    expect(res.status).toBe(200);
    const p = res.body.panel;
    expect(p.warning).toBeNull();
    expect(p.summary.countText).toBe('Aún no hay ningún conteo enviado.');
    expect(p.figures.map((f) => [f.status, f.count])).toEqual([
      ['en_rotura', 0],
      ['casi_minimo', 0],
      ['encima_maximo', 0],
    ]);
    expect(p.estado.rows).toEqual([]);
    expect(p.pedidos.pending).toEqual([]);
    expect(p.recepcion).toEqual([]);
    expect(p.tendencias).toEqual([]);
    // The old Registro data is gone (Control de stock lists counts with the Historial list).
    expect(p.registro).toBeUndefined();
  });

  it('answers 403 to the Tienda account on every Panel endpoint', async () => {
    const shop = await agentFor('user', 'panel-shop@example.com', 'Tienda');
    for (const [method, url] of ENDPOINTS) {
      const res = await shop[method](url).send({});
      expect(res.status, `${method} ${url}`).toBe(403);
    }
  });

  it('Hecho collapses the supplier, stops suggesting its products, and Deshacer restores it', async () => {
    const admin = await agentFor('admin', 'panel-hecho@example.com', 'Sergio Prueba');
    const unit = await pool.query(`INSERT INTO units (name, abrev) VALUES ('Kilos panel', 'kg') RETURNING id`);
    const { rows: products } = await pool.query(
      `INSERT INTO products (name, unit_base_id, min_stock, compulsory_days)
       VALUES ('Tomate panel', $1, 8, '{1,2,3,4,5,6,7}') RETURNING id`,
      [unit.rows[0].id],
    );
    const supplier = await admin.post('/api/suppliers').send({
      name: 'Asentador panel',
      deliveryDays: [1, 4],
      leadDays: 1,
      cutoffTime: '12:00',
      orderMethod: 'portal',
      minOrder: '60 kg',
      minOrderEur: '62,50',
    });
    expect(supplier.status).toBe(201);
    expect(supplier.body.supplier).toMatchObject({ deliveryDays: [1, 4], leadDays: 1, cutoffTime: '12:00', orderMethod: 'portal', minOrder: '60 kg', minOrderEur: 62.5 });
    const supplierId = supplier.body.supplier.id;
    await pool.query(
      `INSERT INTO product_suppliers (product_id, supplier_id, conversion_to_base, is_preferred) VALUES ($1, $2, 1, TRUE)`,
      [products[0].id, supplierId],
    );
    // A count sent jueves 10 at 21:48 Madrid: 3 kg against a minimum of 8.
    const { rows: s } = await pool.query(
      `INSERT INTO count_sessions (status, started_at, closed_at, submitted_at, first_submitted_at, counted_by_name, revision)
       VALUES ('cerrado', '2026-12-10T20:00:00Z', '2026-12-10T20:48:00Z', '2026-12-10T20:48:00Z', '2026-12-10T20:48:00Z', 'Ana', 1)
       RETURNING id`,
    );
    await pool.query(
      `INSERT INTO count_lines (session_id, product_id, counted_qty, reviewed) VALUES ($1, $2, 3, TRUE)`,
      [s[0].id, products[0].id],
    );
    // A supplier with a product but no Días de reparto: folded into one line, not a Próximos row.
    const other = await pool.query(`INSERT INTO suppliers (name) VALUES ('Sin reparto panel') RETURNING id`);
    const otherProduct = await pool.query(
      `INSERT INTO products (name, unit_base_id, min_stock) VALUES ('Pepino panel', $1, 2) RETURNING id`,
      [unit.rows[0].id],
    );
    await pool.query(
      `INSERT INTO product_suppliers (product_id, supplier_id, conversion_to_base, is_preferred) VALUES ($1, $2, 1, TRUE)`,
      [otherProduct.rows[0].id, other.rows[0].id],
    );
    const now = '2026-12-10T22:00:00.000Z'; // jueves 23:00 Madrid

    const before = (await admin.get(`/api/panel?now=${now}`)).body.panel;
    expect(before.summary.countText).toBe('Último conteo: jueves 10, 21:48, enviado por Ana.');
    expect(before.figures[0]).toMatchObject({ count: 1, names: ['Tomate panel'], more: 0 });
    expect(before.estado.rows[0]).toMatchObject({ name: 'Tomate panel', minText: '8 kg', maxText: '' });
    expect(before.pedidos.idle).toEqual([]);
    expect(before.pedidos.sinDias).toBe(1);
    expect(before.pedidos.headline).toBeUndefined();
    const block = before.pedidos.pending[0];
    expect(block).toMatchObject({
      name: 'Asentador panel',
      deadlineText: 'Pedir antes del domingo 13 a las 12:00. Entrega el lunes 14.',
      howText: 'Pedido por su portal. Pedido mínimo: 62,50 €. Otras condiciones: 60 kg.',
      lastHechoText: null,
      lastHechoShort: null,
      ruleText: 'Pedir como muy tarde los domingos y miércoles a las 12:00. Entrega los lunes y jueves.',
      conditionsText: 'Por portal. Pedido mínimo: 62,50 €. Otras condiciones: 60 kg.',
    });
    expect(block.rows.map((r) => [r.name, r.sugeridoText])).toEqual([['Tomate panel', '5 kg']]);
    expect(block.copyText).toBeUndefined();

    const hecho = await admin.post(`/api/panel/suppliers/${supplierId}/hecho`).send({ now });
    expect(hecho.status).toBe(201);
    expect(hecho.body.hecho.deliveryDate).toBe('2026-12-14');
    expect((await admin.post(`/api/panel/suppliers/${supplierId}/hecho`).send({ now })).status).toBe(409);

    const after = (await admin.get(`/api/panel?now=${now}`)).body.panel;
    expect(after.pedidos.pending).toEqual([]);
    expect(after.pedidos.done[0].hecho.text).toBe('Marcado hecho por Sergio Prueba a las 23:00');
    expect(after.pedidos.done[0].lastHechoShort).toBe('Último Hecho: Sergio Prueba, jueves 10');
    expect(after.pedidos.done[0].lastHechoText).toBe('Último Hecho: Sergio Prueba, jueves 10 a las 23:00');

    // Deshacer is refused once the delivery date has passed, and works before it.
    const id = hecho.body.hecho.id;
    expect((await admin.delete(`/api/panel/hecho/${id}`).send({ now: '2026-12-15T09:00:00Z' })).status).toBe(409);
    expect((await admin.delete(`/api/panel/hecho/${id}`).send({ now })).status).toBe(200);
    const restored = (await admin.get(`/api/panel?now=${now}`)).body.panel;
    expect(restored.pedidos.pending.map((p) => p.name)).toEqual(['Asentador panel']);
  });

  it('refuses invalid supplier settings', async () => {
    const admin = await agentFor('admin', 'panel-settings@example.com');
    const bad = (body) => admin.post('/api/suppliers').send({ name: `Prov ${Math.random()}`, ...body });
    expect((await bad({ deliveryDays: [0] })).body.error).toBe('Los días de reparto no son válidos');
    expect((await bad({ leadDays: 8 })).body.error).toBe('La antelación tiene que ser de 0 a 7 días');
    expect((await bad({ cutoffTime: '25:00' })).body.error).toBe('La hora límite no es válida');
    expect((await bad({ orderMethod: 'fax' })).body.error).toBe('La forma de pedir no es válida');
  });

  it('Recepción: rows by expected delivery from the counts, the delivery days and Hecho', async () => {
    const admin = await agentFor('admin', 'panel-recepcion@example.com');
    const unit = await pool.query(`INSERT INTO units (name, abrev) VALUES ('Kilos recepción', 'kg') RETURNING id`);
    // Asentador delivers miércoles (3); Lácteos has no Días de reparto.
    const asentador = await pool.query(`INSERT INTO suppliers (name, delivery_days) VALUES ('Asentador recepción', '{3}') RETURNING id`);
    const lacteos = await pool.query(`INSERT INTO suppliers (name) VALUES ('Lácteos recepción') RETURNING id`);
    const tomate = await pool.query(`INSERT INTO products (name, unit_base_id) VALUES ('Tomate recepción', $1) RETURNING id`, [unit.rows[0].id]);
    const yogur = await pool.query(`INSERT INTO products (name, unit_base_id) VALUES ('Yogur recepción', $1) RETURNING id`, [unit.rows[0].id]);
    await pool.query(
      `INSERT INTO product_suppliers (product_id, supplier_id, conversion_to_base, is_preferred) VALUES ($1, $2, 1, TRUE), ($3, $4, 1, TRUE)`,
      [tomate.rows[0].id, asentador.rows[0].id, yogur.rows[0].id, lacteos.rows[0].id],
    );
    // Night counts martes 8, miércoles 9 and jueves 10 (21:00 Madrid).
    const ids = [];
    for (const day of ['2026-12-08', '2026-12-09', '2026-12-10']) {
      const { rows } = await pool.query(
        `INSERT INTO count_sessions (status, started_at, closed_at, submitted_at, first_submitted_at, counted_by_name, revision)
         VALUES ('cerrado', $1, $1, $1, $1, 'Ana', 1) RETURNING id`,
        [`${day}T20:00:00Z`],
      );
      ids.push(rows[0].id);
    }
    const line = (session, product, qty) =>
      pool.query(`INSERT INTO count_lines (session_id, product_id, counted_qty, reviewed) VALUES ($1, $2, $3, TRUE)`, [session, product, qty]);
    await line(ids[0], tomate.rows[0].id, 3);
    await line(ids[1], tomate.rows[0].id, 11);
    await line(ids[2], tomate.rows[0].id, 9);
    await line(ids[0], yogur.rows[0].id, 2);
    await line(ids[1], yogur.rows[0].id, 2);
    await line(ids[2], yogur.rows[0].id, 10);
    await pool.query(
      `INSERT INTO supplier_orders_done (supplier_id, done_by_name, done_at, delivery_date) VALUES ($1, 'Marc', '2026-12-08T09:00:00Z', '2026-12-09')`,
      [asentador.rows[0].id],
    );

    const res = await admin.get('/api/panel?now=2026-12-10T22:00:00Z');
    expect(res.status).toBe(200);
    expect(res.body.panel.recepcion).toEqual([
      {
        day: '2026-12-10',
        dayText: 'Jueves 10',
        supplierName: 'Lácteos recepción',
        kind: 'sin_entrega',
        estado: 'Subida sin entrega prevista',
        productsText: 'Yogur recepción de 2 a 10 kg',
      },
      {
        day: '2026-12-09',
        dayText: 'Miércoles 9',
        supplierName: 'Asentador recepción',
        kind: 'llego',
        estado: 'Llegó',
        productsText: 'Tomate recepción de 3 a 11 kg',
      },
    ]);
  });

  it('"Conteo sin enviar": who and when it started, how many saved, and the last sent count', async () => {
    const admin = await agentFor('admin', 'panel-aviso@example.com', 'Administrador');
    const { rows: users } = await pool.query(`SELECT id FROM users WHERE email = 'panel-aviso@example.com'`);
    const unit = await pool.query(`INSERT INTO units (name, abrev) VALUES ('Kilos aviso', 'kg') RETURNING id`);
    const { rows: products } = await pool.query(
      `INSERT INTO products (name, unit_base_id, min_stock, compulsory_days)
       VALUES ('Tomate aviso', $1, 8, '{1,2,3,4,5,6,7}') RETURNING id`,
      [unit.rows[0].id],
    );
    // Open since viernes 11 at 17:17 Madrid, 1 product saved; at 19:30 it has been open over 2 hours.
    const { rows: open } = await pool.query(
      `INSERT INTO count_sessions (status, started_at, started_by) VALUES ('abierto', '2026-12-11T16:17:00Z', $1) RETURNING id`,
      [users[0].id],
    );
    await pool.query(
      `INSERT INTO count_lines (session_id, product_id, counted_qty, reviewed) VALUES ($1, $2, 4, TRUE)`,
      [open[0].id, products[0].id],
    );
    const now = '2026-12-11T18:30:00.000Z';

    const none = (await admin.get(`/api/panel?now=${now}`)).body.panel;
    expect(none.warning.text).toBe(
      'Aún no hay ningún conteo enviado.',
    );

    // A count sent jueves 10 at 21:41 Madrid.
    await pool.query(
      `INSERT INTO count_sessions (status, started_at, closed_at, submitted_at, first_submitted_at, counted_by_name, revision)
       VALUES ('cerrado', '2026-12-10T20:10:00Z', '2026-12-10T20:41:00Z', '2026-12-10T20:41:00Z', '2026-12-10T20:41:00Z', 'Ana', 1)`,
    );
    const withLast = (await admin.get(`/api/panel?now=${now}`)).body.panel;
    expect(withLast.warning.text).toBe(
      'Último conteo: jueves 10 a las 21:41.',
    );
    expect(withLast.warning.text).not.toContain('Lleva');
  });
});
