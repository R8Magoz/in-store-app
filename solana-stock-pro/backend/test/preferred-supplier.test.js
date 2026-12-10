import { describe, expect, it } from 'vitest';
import request from 'supertest';
import { createApp } from '../src/app.js';
import { pool } from '../src/db.js';
import { insertUser } from './helpers/users.js';

const app = createApp();

async function loginAdmin(email = 'pref-admin@example.com') {
  await insertUser(pool, { email, password: 'ValidPass12', role: 'admin', passwordResetRequired: false });
  const agent = request.agent(app);
  const login = await agent.post('/api/auth/login').send({ email, password: 'ValidPass12' });
  expect(login.status).toBe(200);
  return agent;
}

async function seed() {
  const unit = await pool.query(`INSERT INTO units (name, abrev, sort_order) VALUES ('Kilogramos', 'kg', 0) RETURNING id`);
  const sup = async (name, active = true) =>
    (await pool.query(`INSERT INTO suppliers (name, is_active) VALUES ($1, $2) RETURNING id`, [name, active])).rows[0].id;
  const prod = async (name) =>
    (
      await pool.query(`INSERT INTO products (name, unit_base_id, is_active) VALUES ($1, $2, TRUE) RETURNING id`, [
        name,
        unit.rows[0].id,
      ])
    ).rows[0].id;
  return {
    supA: await sup('Proveedor A'),
    supB: await sup('Proveedor B'),
    supOff: await sup('Proveedor viejo', false),
    p1: await prod('Harina'),
    p2: await prod('Aceite'),
    p3: await prod('Sal'),
  };
}

async function links(productId) {
  const { rows } = await pool.query(
    `SELECT supplier_id, is_preferred, price FROM product_suppliers WHERE product_id = $1 ORDER BY supplier_id`,
    [productId],
  );
  return rows;
}

async function preferredOf(productId) {
  const { rows } = await pool.query(
    `SELECT supplier_id FROM product_suppliers WHERE product_id = $1 AND is_preferred = TRUE`,
    [productId],
  );
  return rows.map((r) => r.supplier_id);
}

describe('preferred supplier per product', () => {
  it('sets, changes and clears a product preferred supplier, never writing a price', async () => {
    const agent = await loginAdmin();
    const ids = await seed();

    let res = await agent.post('/api/products/preferred-supplier').send({ productIds: [ids.p1], supplierId: ids.supA });
    expect(res.status).toBe(200);
    expect(res.body.previous).toEqual([{ productId: ids.p1, supplierId: null }]);
    expect(await preferredOf(ids.p1)).toEqual([ids.supA]);

    const list = await agent.get('/api/products');
    const row = list.body.products.find((p) => p.id === ids.p1);
    expect(row.preferredSupplierId).toBe(ids.supA);
    expect(row.preferredSupplierName).toBe('Proveedor A');
    expect(row).not.toHaveProperty('price');

    res = await agent.post('/api/products/preferred-supplier').send({ productIds: [ids.p1], supplierId: ids.supB });
    expect(res.status).toBe(200);
    expect(await preferredOf(ids.p1)).toEqual([ids.supB]);

    res = await agent.post('/api/products/preferred-supplier').send({ items: [{ productId: ids.p1, supplierId: null }] });
    expect(res.status).toBe(200);
    expect(await preferredOf(ids.p1)).toEqual([]);

    const all = await pool.query(`SELECT count(*)::int AS n FROM product_suppliers WHERE price IS NOT NULL`);
    expect(all.rows[0].n).toBe(0);
  });

  it('keeps at most one preferred supplier per product', async () => {
    const agent = await loginAdmin('pref-one@example.com');
    const ids = await seed();
    await agent.post('/api/products/preferred-supplier').send({ productIds: [ids.p1], supplierId: ids.supA });
    await agent.post('/api/products/preferred-supplier').send({ productIds: [ids.p1], supplierId: ids.supB });
    const rows = await links(ids.p1);
    expect(rows.filter((r) => r.is_preferred)).toHaveLength(1);

    // The database refuses a second preferred link too (partial unique index).
    await expect(
      pool.query(`UPDATE product_suppliers SET is_preferred = TRUE WHERE product_id = $1`, [ids.p1]),
    ).rejects.toMatchObject({ code: '23505' });
  });

  it('does not assign an inactive supplier', async () => {
    const agent = await loginAdmin('pref-off@example.com');
    const ids = await seed();
    const res = await agent.post('/api/products/preferred-supplier').send({ productIds: [ids.p1], supplierId: ids.supOff });
    expect(res.status).toBe(400);
    expect(await preferredOf(ids.p1)).toEqual([]);
  });

  it('undoes a bulk assign exactly, including products that had none', async () => {
    const agent = await loginAdmin('pref-undo@example.com');
    const ids = await seed();
    // p1: preferred A. p2: non-preferred link to B. p3: nothing.
    await agent.post('/api/products/preferred-supplier').send({ productIds: [ids.p1], supplierId: ids.supA });
    await pool.query(
      `INSERT INTO product_suppliers (product_id, supplier_id, conversion_to_base, purchase_format, is_preferred)
       VALUES ($1, $2, 5, 'Caja 5 L', FALSE)`,
      [ids.p2, ids.supB],
    );
    const before = {
      p1: await links(ids.p1),
      p2: await links(ids.p2),
      p3: await links(ids.p3),
    };
    const fmtBefore = await pool.query(`SELECT purchase_format, conversion_to_base FROM product_suppliers WHERE product_id = $1`, [ids.p2]);

    const res = await agent
      .post('/api/products/preferred-supplier')
      .send({ productIds: [ids.p1, ids.p2, ids.p3], supplierId: ids.supB });
    expect(res.status).toBe(200);
    expect(res.body.updated).toBe(3);
    for (const p of [ids.p1, ids.p2, ids.p3]) expect(await preferredOf(p)).toEqual([ids.supB]);

    const undo = await agent.post('/api/products/preferred-supplier').send({
      items: res.body.previous,
      removeLinks: res.body.created,
    });
    expect(undo.status).toBe(200);
    expect(await links(ids.p1)).toEqual(before.p1);
    expect(await links(ids.p2)).toEqual(before.p2);
    expect(await links(ids.p3)).toEqual(before.p3);
    const fmtAfter = await pool.query(`SELECT purchase_format, conversion_to_base FROM product_suppliers WHERE product_id = $1`, [ids.p2]);
    expect(fmtAfter.rows).toEqual(fmtBefore.rows);

    const priced = await pool.query(`SELECT count(*)::int AS n FROM product_suppliers WHERE price IS NOT NULL`);
    expect(priced.rows[0].n).toBe(0);
  });

  it('is for admins only', async () => {
    await insertUser(pool, { email: 'pref-shop@example.com', password: 'ValidPass12', role: 'user', passwordResetRequired: false });
    const agent = request.agent(app);
    await agent.post('/api/auth/login').send({ email: 'pref-shop@example.com', password: 'ValidPass12' });
    const ids = await seed();
    const res = await agent.post('/api/products/preferred-supplier').send({ productIds: [ids.p1], supplierId: ids.supA });
    expect(res.status).toBe(403);
  });
});
