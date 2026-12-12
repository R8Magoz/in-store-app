import { describe, expect, it } from 'vitest';
import request from 'supertest';
import { createApp } from '../src/app.js';
import { pool } from '../src/db.js';
import { insertUser } from './helpers/users.js';

const app = createApp();

async function loginAs(role, email) {
  await insertUser(pool, {
    email,
    password: 'ValidPass12',
    role,
    passwordResetRequired: false,
  });
  const agent = request.agent(app);
  const login = await agent.post('/api/auth/login').send({
    email,
    password: 'ValidPass12',
  });
  expect(login.status).toBe(200);
  return agent;
}

async function seedBaseCatalogue() {
  const unit = await pool.query(
    `INSERT INTO units (name, abrev, sort_order) VALUES ('Kilogramos', 'kg', 0) RETURNING id`,
  );
  const unit2 = await pool.query(
    `INSERT INTO units (name, abrev, sort_order) VALUES ('Sacos', 'sacos', 1) RETURNING id`,
  );
  const family = await pool.query(
    `INSERT INTO families (name, color_token, sort_order) VALUES ('Secos', 'harina', 0) RETURNING id`,
  );
  const supplierA = await pool.query(
    `INSERT INTO suppliers (name, contact_name) VALUES ('Proveedor A', 'Ana') RETURNING id`,
  );
  const supplierB = await pool.query(
    `INSERT INTO suppliers (name, contact_name) VALUES ('Proveedor B', 'Bea') RETURNING id`,
  );
  return {
    unitId: unit.rows[0].id,
    unit2Id: unit2.rows[0].id,
    familyId: family.rows[0].id,
    supplierAId: supplierA.rows[0].id,
    supplierBId: supplierB.rows[0].id,
  };
}

describe('catalogue writes require admin', () => {
  it('returns 403 for role user on every catalogue write', async () => {
    const agent = await loginAs('user', 'shop-cat@example.com');
    const ids = await seedBaseCatalogue();

    const writes = [
      () => agent.post('/api/units').send({ name: 'X', abrev: 'x' }),
      () => agent.patch(`/api/units/${ids.unitId}`).send({ name: 'Kg' }),
      () => agent.delete(`/api/units/${ids.unitId}`),
      () => agent.put('/api/units/reorder').send({ ids: [ids.unitId] }),
      () => agent.post('/api/families').send({ name: 'Nueva', colorToken: 'oliva' }),
      () => agent.patch(`/api/families/${ids.familyId}`).send({ name: 'Secos 2' }),
      () => agent.delete(`/api/families/${ids.familyId}`),
      () => agent.put('/api/families/reorder').send({ ids: [ids.familyId] }),
      () => agent.post('/api/suppliers').send({ name: 'Nuevo Prov' }),
      () => agent.patch(`/api/suppliers/${ids.supplierAId}`).send({ name: 'Prov A2' }),
      () => agent.delete(`/api/suppliers/${ids.supplierAId}`),
      () =>
        agent.post('/api/products').send({
          name: 'Producto X',
          unitBaseId: ids.unitId,
          familyId: ids.familyId,
        }),
      () =>
        agent.put(`/api/products/${ids.unitId}`).send({
          name: 'Nope',
          unitBaseId: ids.unitId,
        }),
      () => agent.delete(`/api/products/${ids.unitId}`),
      () =>
        agent.put(`/api/products/${ids.unitId}/suppliers`).send({
          suppliers: [],
        }),
      () => agent.patch('/api/settings').send({ storeName: 'Hack' }),
    ];

    for (const call of writes) {
      const res = await call();
      expect(res.status).toBe(403);
      expect(res.body.error).toBe('No autorizado');
    }
  });
});

describe('supplier contact fields', () => {
  it('stores website and whatsapp on create and patch', async () => {
    const agent = await loginAs('admin', 'admin-supplier-contact@example.com');
    const created = await agent.post('/api/suppliers').send({
      name: 'Contacto Web',
      contactName: 'Luis',
      phone: '+34600111222',
      whatsapp: '+34600999888',
      email: 'luis@prov.test',
      website: 'https://prov.test',
      orderNotes: 'Pedir lunes',
    });
    expect(created.status).toBe(201);
    expect(created.body.supplier).toMatchObject({
      name: 'Contacto Web',
      whatsapp: '+34600999888',
      website: 'https://prov.test',
    });

    const patched = await agent.patch(`/api/suppliers/${created.body.supplier.id}`).send({
      whatsapp: '+34600111222',
      website: 'prov.es',
    });
    expect(patched.status).toBe(200);
    expect(patched.body.supplier.whatsapp).toBe('+34600111222');
    expect(patched.body.supplier.website).toBe('prov.es');

    const list = await agent.get('/api/suppliers');
    expect(list.status).toBe(200);
    const row = list.body.suppliers.find((s) => s.id === created.body.supplier.id);
    expect(row.productCount).toBe(0);
    expect(row.website).toBe('prov.es');
  });
});

describe('supplier merge', () => {
  it('moves exclusive links and deactivates the source supplier', async () => {
    const agent = await loginAs('admin', 'admin-merge@example.com');
    const ids = await seedBaseCatalogue();

    const create = await agent.post('/api/products').send({
      name: 'Harina merge',
      unitBaseId: ids.unitId,
      familyId: ids.familyId,
      suppliers: [
        {
          supplierId: ids.supplierAId,
          purchaseFormat: 'Saco',
          purchaseUnitId: ids.unit2Id,
          conversionToBase: 1,
          price: 10,
          purchaseMultiple: 1,
          isPreferred: true,
          supplierSku: 'A-1',
        },
      ],
    });
    expect(create.status).toBe(201);
    const productId = create.body.product.id;

    const onlyOnB = await agent.post('/api/products').send({
      name: 'Levadura merge',
      unitBaseId: ids.unitId,
      familyId: ids.familyId,
      suppliers: [
        {
          supplierId: ids.supplierBId,
          purchaseFormat: 'Bloque',
          purchaseUnitId: ids.unitId,
          conversionToBase: 1,
          price: 4,
          purchaseMultiple: 1,
          isPreferred: true,
          supplierSku: 'B-only',
        },
      ],
    });
    expect(onlyOnB.status).toBe(201);

    const merge = await agent
      .post(`/api/suppliers/${ids.supplierBId}/merge`)
      .send({ intoSupplierId: ids.supplierAId });
    expect(merge.status).toBe(200);
    expect(merge.body.supplier.isActive).toBe(false);
    expect(merge.body.moved).toBeGreaterThanOrEqual(1);

    const { rows: links } = await pool.query(
      `SELECT supplier_id FROM product_suppliers WHERE product_id = $1`,
      [onlyOnB.body.product.id],
    );
    expect(links).toHaveLength(1);
    expect(links[0].supplier_id).toBe(ids.supplierAId);

    const { rows: remainingOnB } = await pool.query(
      `SELECT count(*)::int AS c FROM product_suppliers WHERE supplier_id = $1`,
      [ids.supplierBId],
    );
    expect(remainingOnB[0].c).toBe(0);

    // product already on A keeps its A link; B overlap is dropped
    const { rows: aLinks } = await pool.query(
      `SELECT supplier_id FROM product_suppliers WHERE product_id = $1`,
      [productId],
    );
    expect(aLinks).toHaveLength(1);
    expect(aLinks[0].supplier_id).toBe(ids.supplierAId);
  });

  it('copies empty contact fields from the absorbed duplicate onto the keeper', async () => {
    const agent = await loginAs('admin', 'admin-merge-contacts@example.com');
    const ids = await seedBaseCatalogue();

    await agent.patch(`/api/suppliers/${ids.supplierAId}`).send({
      contactName: 'Ana Keeper',
      phone: '',
      email: 'keeper@example.com',
      website: '',
    });
    await agent.patch(`/api/suppliers/${ids.supplierBId}`).send({
      contactName: 'Duplicado',
      phone: '+34600111222',
      email: 'dup@example.com',
      website: 'https://dup.example',
    });

    const merge = await agent
      .post(`/api/suppliers/${ids.supplierBId}/merge`)
      .send({ intoSupplierId: ids.supplierAId });
    expect(merge.status).toBe(200);
    expect(merge.body.intoSupplier).toMatchObject({
      contactName: 'Ana Keeper',
      phone: '+34600111222',
      email: 'keeper@example.com',
      website: 'https://dup.example',
      isActive: true,
    });
    expect(merge.body.supplier.isActive).toBe(false);
  });
});

describe('preferred supplier swap', () => {
  it('leaves exactly one preferred after swap in the same transaction', async () => {
    const agent = await loginAs('admin', 'admin-pref@example.com');
    const ids = await seedBaseCatalogue();

    const create = await agent.post('/api/products').send({
      name: 'Harina test',
      unitBaseId: ids.unitId,
      familyId: ids.familyId,
      suppliers: [
        {
          supplierId: ids.supplierAId,
          purchaseFormat: 'Saco',
          purchaseUnitId: ids.unit2Id,
          conversionToBase: 1,
          price: 10,
          purchaseMultiple: 1,
          isPreferred: true,
          supplierSku: 'A-1',
        },
        {
          supplierId: ids.supplierBId,
          purchaseFormat: 'Caja',
          purchaseUnitId: ids.unitId,
          conversionToBase: 2,
          price: 20,
          purchaseMultiple: 1,
          isPreferred: false,
          supplierSku: 'B-1',
        },
      ],
    });
    expect(create.status).toBe(201);
    const productId = create.body.product.id;

    const swap = await agent.put(`/api/products/${productId}/suppliers`).send({
      suppliers: [
        {
          supplierId: ids.supplierAId,
          purchaseFormat: 'Saco',
          purchaseUnitId: ids.unit2Id,
          conversionToBase: 1,
          price: 10,
          purchaseMultiple: 1,
          isPreferred: false,
          supplierSku: 'A-1',
        },
        {
          supplierId: ids.supplierBId,
          purchaseFormat: 'Caja',
          purchaseUnitId: ids.unitId,
          conversionToBase: 2,
          price: 20,
          purchaseMultiple: 1,
          isPreferred: true,
          supplierSku: 'B-1',
        },
      ],
    });
    expect(swap.status).toBe(200);
    const preferred = swap.body.suppliers.filter((s) => s.isPreferred);
    expect(preferred).toHaveLength(1);
    expect(preferred[0].supplierId).toBe(ids.supplierBId);

    const { rows } = await pool.query(
      `SELECT COUNT(*)::int AS c FROM product_suppliers
       WHERE product_id = $1 AND is_preferred = TRUE`,
      [productId],
    );
    expect(rows[0].c).toBe(1);
  });
});

describe('soft-deleted product', () => {
  it('remains resolvable by id after deactivation', async () => {
    const agent = await loginAs('admin', 'admin-soft@example.com');
    const ids = await seedBaseCatalogue();

    const create = await agent.post('/api/products').send({
      name: 'Producto soft',
      unitBaseId: ids.unitId,
      familyId: ids.familyId,
      suppliers: [{ supplierId: ids.supplierAId, conversionToBase: 1 }],
    });
    expect(create.status).toBe(201);
    const productId = create.body.product.id;

    const del = await agent.delete(`/api/products/${productId}`);
    expect(del.status).toBe(200);
    expect(del.body.product.isActive).toBe(false);

    const list = await agent.get('/api/products');
    expect(list.status).toBe(200);
    expect(list.body.products.find((p) => p.id === productId)).toBeUndefined();

    const byId = await agent.get(`/api/products/${productId}`);
    expect(byId.status).toBe(200);
    expect(byId.body.product.id).toBe(productId);
    expect(byId.body.product.isActive).toBe(false);
  });
});

describe('duplicate family name', () => {
  it('returns 409', async () => {
    const agent = await loginAs('admin', 'admin-fam@example.com');
    const first = await agent.post('/api/families').send({
      name: 'Secos',
      colorToken: 'oliva',
    });
    expect(first.status).toBe(201);

    const dup = await agent.post('/api/families').send({
      name: '  secos ',
      colorToken: 'teja',
    });
    expect(dup.status).toBe(409);
    expect(dup.body.error).toMatch(/familia/i);
  });
});

describe('settings', () => {
  it('allows authenticated GET and admin PATCH', async () => {
    const userAgent = await loginAs('user', 'settings-user@example.com');
    const getUser = await userAgent.get('/api/settings');
    expect(getUser.status).toBe(200);
    expect(getUser.body.settings.storeName).toBeTruthy();
    expect(getUser.body.settings).not.toHaveProperty('notifyEmails');

    const patchUser = await userAgent.patch('/api/settings').send({ storeName: 'No' });
    expect(patchUser.status).toBe(403);

    const adminAgent = await loginAs('admin', 'settings-admin@example.com');
    const patch = await adminAgent.patch('/api/settings').send({
      storeName: 'Solana Test',
      currency: 'EUR',
      defaultMinStock: 2,
      notifyEmails: ['sergio@solana.local'],
    });
    expect(patch.status).toBe(200);
    expect(patch.body.settings.storeName).toBe('Solana Test');
    expect(patch.body.settings.defaultMinStock).toBe(2);
    expect(patch.body.settings.notifyEmails).toEqual(['sergio@solana.local']);

    const getAdmin = await adminAgent.get('/api/settings');
    expect(getAdmin.status).toBe(200);
    expect(getAdmin.body.settings.notifyEmails).toEqual(['sergio@solana.local']);

    const getUserAfter = await userAgent.get('/api/settings');
    expect(getUserAfter.status).toBe(200);
    expect(getUserAfter.body.settings).not.toHaveProperty('notifyEmails');
    expect(JSON.stringify(getUserAfter.body)).not.toContain('sergio@solana.local');
  });
});

describe('every product has a supplier', () => {
  it('a new product without a supplier is rejected; links cannot drop to none; a single link is the supplier', async () => {
    const agent = await loginAs('admin', 'admin-supplier-required@example.com');
    const ids = await seedBaseCatalogue();

    const none = await agent.post('/api/products').send({ name: 'Sin proveedor', unitBaseId: ids.unitId });
    expect(none.status).toBe(400);
    expect(none.body.error).toBe('Elige el proveedor del producto');
    const empty = await agent.post('/api/products').send({ name: 'Sin proveedor', unitBaseId: ids.unitId, suppliers: [] });
    expect(empty.status).toBe(400);
    expect((await pool.query(`SELECT count(*)::int AS c FROM products WHERE name = 'Sin proveedor'`)).rows[0].c).toBe(0);

    // One link, not marked: it becomes the preferred supplier.
    const one = await agent
      .post('/api/products')
      .send({ name: 'Con proveedor', unitBaseId: ids.unitId, suppliers: [{ supplierId: ids.supplierAId, conversionToBase: 1 }] });
    expect(one.status).toBe(201);
    expect(one.body.product.suppliers).toMatchObject([{ supplierId: ids.supplierAId, isPreferred: true }]);
    const id = one.body.product.id;

    // Two links and none marked: which one is the supplier is not clear.
    const two = await agent.put(`/api/products/${id}/suppliers`).send({
      suppliers: [
        { supplierId: ids.supplierAId, conversionToBase: 1 },
        { supplierId: ids.supplierBId, conversionToBase: 1 },
      ],
    });
    expect(two.status).toBe(400);
    expect(two.body.error).toBe('Elige el proveedor del producto');

    for (const call of [
      () => agent.put(`/api/products/${id}/suppliers`).send({ suppliers: [] }),
      () => agent.put(`/api/products/${id}`).send({ suppliers: [] }),
      () => agent.patch(`/api/products/${id}`).send({ suppliers: [] }),
    ]) {
      const res = await call();
      expect(res.status).toBe(400);
      expect(res.body.error).toBe('Elige el proveedor del producto');
    }

    // Edits that leave the suppliers alone still work.
    const patched = await agent.patch(`/api/products/${id}`).send({ minStock: 4 });
    expect(patched.status).toBe(200);
    expect(patched.body.product.suppliers).toHaveLength(1);
  });
});
