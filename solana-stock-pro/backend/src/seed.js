import argon2 from 'argon2';
import { pool } from './db.js';
import { assertConfig, config } from './config.js';
import { insertMovement } from './services/stock.js';

async function seedAdmin() {
  const email = normalizeEmail(config.initialAdminEmail);
  const plain = config.initialAdminPassword;
  const minLen = config.passwordPolicy.minLength;
  if (!plain || String(plain).length < minLen) {
    throw new Error(`INITIAL_ADMIN_PASSWORD debe tener al menos ${minLen} caracteres`);
  }

  const { rows } = await pool.query('SELECT id FROM users WHERE lower(trim(email)) = $1', [email]);
  if (rows.length > 0) {
    console.log('Seed admin omitido: ya existe', email);
    return rows[0].id;
  }

  const hash = await argon2.hash(plain, { type: argon2.argon2id });
  const inserted = await pool.query(
    `INSERT INTO users (full_name, email, password_hash, role, password_reset_required, is_active, created_by, updated_by)
     VALUES ($1, $2, $3, 'admin', true, true, NULL, NULL)
     RETURNING id`,
    ['Administrador', email, hash],
  );
  console.log('Admin sembrado:', email, '(rol: admin, debe cambiar contraseña en primer acceso)');
  return inserted.rows[0].id;
}

const COLOR_TOKENS = ['oliva', 'azulejo', 'teja', 'sol', 'harina'];

/** Prototype initialDB mapped to 007 schema (no stockActual). */
const CATALOGUE_SEED = {
  families: [
    { name: 'Secos', colorToken: 'harina' },
    { name: 'Líquidos', colorToken: 'oliva' },
    { name: 'Café', colorToken: 'teja' },
    { name: 'Empaque', colorToken: 'azulejo' },
  ],
  units: [
    { name: 'Kilogramos', abrev: 'kg', sortOrder: 0 },
    { name: 'Gramos', abrev: 'g', sortOrder: 1 },
    { name: 'Litros', abrev: 'L', sortOrder: 2 },
    { name: 'Sacos', abrev: 'sacos', sortOrder: 3 },
    { name: 'Cajas', abrev: 'cajas', sortOrder: 4 },
    { name: 'Unidades', abrev: 'ud', sortOrder: 5 },
    { name: 'Mililitros', abrev: 'ml', sortOrder: 6 },
  ],
  suppliers: [
    {
      name: 'Distribuciones Mediterráneo',
      contactName: 'Carlos Roca',
      phone: '+34 600 123 456',
      email: 'pedidos@distmed.com',
      orderNotes: 'Entregas por la puerta trasera.',
    },
    {
      name: 'Finca Los Olivos',
      contactName: 'María Silva',
      phone: '+34 611 222 333',
      email: 'ventas@fincaolivos.es',
      orderNotes: 'Aceite de alta gama.',
    },
  ],
  products: [
    {
      name: 'Harina de Almendra Ecológica',
      family: 'Secos',
      unit: 'Sacos',
      minStock: 8,
      targetStock: 15,
      imgUrl:
        'https://images.unsplash.com/photo-1578334460454-e0b503049b25?auto=format&fit=crop&w=150&q=80',
      suppliers: [
        {
          supplier: 'Distribuciones Mediterráneo',
          purchaseFormat: 'Saco 10kg',
          purchaseUnit: 'Sacos',
          conversionToBase: 1,
          price: 45.0,
          purchaseMultiple: 1,
          isPreferred: true,
          supplierSku: 'HAR-001',
        },
      ],
    },
    {
      name: 'Aceite de Oliva Virgen Extra',
      family: 'Líquidos',
      unit: 'Litros',
      minStock: 15,
      targetStock: 30,
      imgUrl:
        'https://images.unsplash.com/photo-1474965044302-8a9d15024b45?auto=format&fit=crop&w=150&q=80',
      suppliers: [
        {
          supplier: 'Finca Los Olivos',
          purchaseFormat: 'Lata 5L',
          purchaseUnit: 'Litros',
          conversionToBase: 5,
          price: 32.5,
          purchaseMultiple: 1,
          isPreferred: true,
          supplierSku: 'AOVE-5L',
        },
      ],
    },
    {
      name: 'Café en Grano (Tueste Oscuro)',
      family: 'Café',
      unit: 'Kilogramos',
      minStock: 10,
      targetStock: 20,
      imgUrl:
        'https://images.unsplash.com/photo-1559525839-b184a4d698c7?auto=format&fit=crop&w=150&q=80',
      suppliers: [
        {
          supplier: 'Distribuciones Mediterráneo',
          purchaseFormat: 'Caja 6x1kg',
          purchaseUnit: 'Kilogramos',
          conversionToBase: 6,
          price: 72.0,
          purchaseMultiple: 1,
          isPreferred: true,
          supplierSku: 'CAF-06',
        },
      ],
    },
    {
      name: 'Cajas de Empaque (Medianas)',
      family: 'Empaque',
      unit: 'Cajas',
      minStock: 5,
      targetStock: 10,
      imgUrl:
        'https://images.unsplash.com/photo-1605600659873-d808a1d82f7c?auto=format&fit=crop&w=150&q=80',
      suppliers: [
        {
          supplier: 'Distribuciones Mediterráneo',
          purchaseFormat: 'Pack 100uds',
          purchaseUnit: 'Cajas',
          conversionToBase: 1,
          price: 25.0,
          purchaseMultiple: 1,
          isPreferred: true,
          supplierSku: 'CAJ-MED',
        },
      ],
    },
  ],
};

async function upsertByName(table, name, insertSql, insertParams, updateSql, updateParams) {
  const existing = await pool.query(
    `SELECT id FROM ${table} WHERE lower(trim(name)) = lower(trim($1))`,
    [name],
  );
  if (existing.rows[0]) {
    if (updateSql) {
      await pool.query(updateSql, [...updateParams, existing.rows[0].id]);
    }
    return existing.rows[0].id;
  }
  const { rows } = await pool.query(insertSql, insertParams);
  return rows[0].id;
}

async function seedCatalogue(actorId) {
  const familyIds = {};
  for (let i = 0; i < CATALOGUE_SEED.families.length; i++) {
    const f = CATALOGUE_SEED.families[i];
    const colorToken = f.colorToken || COLOR_TOKENS[i % COLOR_TOKENS.length];
    const id = await upsertByName(
      'families',
      f.name,
      `INSERT INTO families (name, color_token, sort_order, created_by, updated_by)
       VALUES ($1, $2, $3, $4, $4) RETURNING id`,
      [f.name, colorToken, i, actorId],
      `UPDATE families SET color_token = $1, sort_order = $2, is_active = TRUE,
         updated_at = now(), updated_by = $3 WHERE id = $4`,
      [colorToken, i, actorId],
    );
    familyIds[f.name] = id;
  }
  console.log('Familias sembradas:', Object.keys(familyIds).length);

  const unitIds = {};
  for (const u of CATALOGUE_SEED.units) {
    const id = await upsertByName(
      'units',
      u.name,
      `INSERT INTO units (name, abrev, sort_order, created_by, updated_by)
       VALUES ($1, $2, $3, $4, $4) RETURNING id`,
      [u.name, u.abrev, u.sortOrder, actorId],
      `UPDATE units SET abrev = $1, sort_order = $2, is_active = TRUE,
         updated_at = now(), updated_by = $3 WHERE id = $4`,
      [u.abrev, u.sortOrder, actorId],
    );
    unitIds[u.name] = id;
  }
  console.log('Unidades sembradas:', Object.keys(unitIds).length);

  const supplierIds = {};
  for (const s of CATALOGUE_SEED.suppliers) {
    const id = await upsertByName(
      'suppliers',
      s.name,
      `INSERT INTO suppliers (name, contact_name, phone, email, order_notes, created_by, updated_by)
       VALUES ($1, $2, $3, $4, $5, $6, $6) RETURNING id`,
      [s.name, s.contactName, s.phone, s.email, s.orderNotes, actorId],
      `UPDATE suppliers SET contact_name = $1, phone = $2, email = $3, order_notes = $4,
         is_active = TRUE, updated_at = now(), updated_by = $5 WHERE id = $6`,
      [s.contactName, s.phone, s.email, s.orderNotes, actorId],
    );
    supplierIds[s.name] = id;
  }
  console.log('Proveedores sembrados:', Object.keys(supplierIds).length);

  for (const p of CATALOGUE_SEED.products) {
    const familyId = familyIds[p.family] || null;
    const unitBaseId = unitIds[p.unit] || null;
    const productId = await upsertByName(
      'products',
      p.name,
      `INSERT INTO products (
         name, family_id, unit_base_id, min_stock, target_stock, img_url, created_by, updated_by
       ) VALUES ($1, $2, $3, $4, $5, $6, $7, $7) RETURNING id`,
      [p.name, familyId, unitBaseId, p.minStock, p.targetStock, p.imgUrl, actorId],
      `UPDATE products SET family_id = $1, unit_base_id = $2, min_stock = $3, target_stock = $4,
         img_url = $5, is_active = TRUE, updated_at = now(), updated_by = $6 WHERE id = $7`,
      [familyId, unitBaseId, p.minStock, p.targetStock, p.imgUrl, actorId],
    );

    for (const link of p.suppliers || []) {
      const supplierId = supplierIds[link.supplier];
      const purchaseUnitId = unitIds[link.purchaseUnit] || null;
      if (!supplierId) continue;
      const existing = await pool.query(
        `SELECT id FROM product_suppliers WHERE product_id = $1 AND supplier_id = $2`,
        [productId, supplierId],
      );
      if (existing.rows[0]) {
        // Ensure at most one preferred: clear others first if this link is preferred
        if (link.isPreferred) {
          await pool.query(
            `UPDATE product_suppliers SET is_preferred = FALSE, updated_at = now(), updated_by = $1
             WHERE product_id = $2 AND id <> $3 AND is_preferred = TRUE`,
            [actorId, productId, existing.rows[0].id],
          );
        }
        await pool.query(
          `UPDATE product_suppliers SET
             purchase_format = $1, purchase_unit_id = $2, conversion_to_base = $3,
             price = $4, purchase_multiple = $5, is_preferred = $6, supplier_sku = $7,
             updated_at = now(), updated_by = $8
           WHERE id = $9`,
          [
            link.purchaseFormat,
            purchaseUnitId,
            link.conversionToBase,
            link.price,
            link.purchaseMultiple,
            Boolean(link.isPreferred),
            link.supplierSku,
            actorId,
            existing.rows[0].id,
          ],
        );
      } else {
        if (link.isPreferred) {
          await pool.query(
            `UPDATE product_suppliers SET is_preferred = FALSE, updated_at = now(), updated_by = $1
             WHERE product_id = $2 AND is_preferred = TRUE`,
            [actorId, productId],
          );
        }
        await pool.query(
          `INSERT INTO product_suppliers (
             product_id, supplier_id, purchase_format, purchase_unit_id,
             conversion_to_base, price, purchase_multiple, is_preferred, supplier_sku,
             created_by, updated_by
           ) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$10)`,
          [
            productId,
            supplierId,
            link.purchaseFormat,
            purchaseUnitId,
            link.conversionToBase,
            link.price,
            link.purchaseMultiple,
            Boolean(link.isPreferred),
            link.supplierSku,
            actorId,
          ],
        );
      }
    }
  }
  console.log('Productos sembrados:', CATALOGUE_SEED.products.length);
}

async function seedGuides(actorId) {
  // Categories
  const cats = [
    { name: 'Pitas', sort: 1 },
    { name: 'Funcionamiento', sort: 2 },
  ];
  const catIds = {};
  for (const c of cats) {
    const existing = await pool.query(
      `SELECT id FROM guide_categories WHERE lower(trim(name)) = lower(trim($1))`,
      [c.name],
    );
    if (existing.rows[0]) {
      catIds[c.name] = existing.rows[0].id;
      continue;
    }
    const { rows } = await pool.query(
      `INSERT INTO guide_categories (name, sort_order, created_by, updated_by)
       VALUES ($1, $2, $3, $3) RETURNING id`,
      [c.name, c.sort, actorId],
    );
    catIds[c.name] = rows[0].id;
    console.log('Categoría sembrada:', c.name);
  }

  const slug = 'pita-ejemplo-borrador';
  const exists = await pool.query(`SELECT id FROM guides WHERE slug = $1`, [slug]);
  if (exists.rows[0]) {
    console.log('Receta de ejemplo ya existe:', slug);
    return;
  }

  const unit = await pool.query(`SELECT id FROM units WHERE abrev = 'ud' LIMIT 1`);
  const unitId = unit.rows[0]?.id || null;

  const { rows: gRows } = await pool.query(
    `INSERT INTO guides (
       type, title, slug, category_id, summary, prep_minutes, yield_qty, yield_unit_id,
       is_published, version, created_by, updated_by
     ) VALUES (
       'receta', 'Pita de ejemplo (borrador)', $1, $2,
       'Receta de demostración con tres pasos. Solo visible para administradores hasta publicarla.',
       15, 1, $3, FALSE, 1, $4, $4
     ) RETURNING id`,
    [slug, catIds['Pitas'], unitId, actorId],
  );
  const guideId = gRows[0].id;

  await pool.query(
    `INSERT INTO guide_ingredients (guide_id, free_text_name, quantity, unit_id, sort_order, created_by, updated_by)
     VALUES
       ($1, 'Harina de pita', 200, $2, 0, $3, $3),
       ($1, 'Agua tibia', 120, $2, 1, $3, $3)`,
    [guideId, unitId, actorId],
  );

  const steps = [
    'Mezcla la harina con el agua hasta obtener una masa homogénea.',
    'Deja reposar 10 minutos cubierta con un paño limpio.',
    'Forma la pita y cocínala a fuego medio hasta que hinche.',
  ];
  for (let i = 0; i < steps.length; i++) {
    await pool.query(
      `INSERT INTO guide_steps (guide_id, step_number, instruction, tip, timer_seconds, created_by, updated_by)
       VALUES ($1, $2, $3, $4, $5, $6, $6)`,
      [
        guideId,
        i + 1,
        steps[i],
        i === 1 ? 'El reposo mejora la textura.' : null,
        i === 1 ? 600 : null,
        actorId,
      ],
    );
  }

  console.log('Receta borrador sembrada:', slug);
}

function normalizeEmail(e) {
  return String(e || '').trim().toLowerCase();
}

/** Prototype stockActual values — only as inicial movements when AUTH_TEST_MODE. */
const INITIAL_STOCK_BY_NAME = {
  'Harina de Almendra Ecológica': 5,
  'Aceite de Oliva Virgen Extra': 10.5,
  'Café en Grano (Tueste Oscuro)': 4.25,
  'Cajas de Empaque (Medianas)': 6,
};

async function seedInitialStock(actorId) {
  if (!config.authTestMode) {
    console.log('Seed stock inicial omitido (AUTH_TEST_MODE=false)');
    return;
  }
  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    for (const [name, qty] of Object.entries(INITIAL_STOCK_BY_NAME)) {
      const { rows } = await client.query(
        `SELECT id FROM products WHERE lower(trim(name)) = lower(trim($1)) AND is_active = TRUE`,
        [name],
      );
      if (!rows[0]) continue;
      const productId = rows[0].id;
      const existing = await client.query(
        `SELECT id FROM stock_movements
         WHERE product_id = $1 AND type = 'inicial' LIMIT 1`,
        [productId],
      );
      if (existing.rows[0]) continue;
      await insertMovement(client, {
        productId,
        quantity: qty,
        type: 'inicial',
        reason: 'Stock inicial (modo prueba)',
        createdBy: actorId,
      });
    }
    await client.query('COMMIT');
    console.log('Movimientos iniciales sembrados (AUTH_TEST_MODE)');
  } catch (e) {
    await client.query('ROLLBACK');
    throw e;
  } finally {
    client.release();
  }
}

async function seed() {
  assertConfig();
  const adminId = await seedAdmin();
  // Prefer an existing admin if seedAdmin was skipped without returning id from first query path
  let actorId = adminId;
  if (!actorId) {
    const { rows } = await pool.query(
      `SELECT id FROM users WHERE role = 'admin' AND is_active = TRUE ORDER BY created_at ASC LIMIT 1`,
    );
    actorId = rows[0]?.id || null;
  }
  await seedCatalogue(actorId);
  await seedInitialStock(actorId);
  await seedGuides(actorId);
  await pool.end();
}

seed().catch((err) => {
  console.error(err);
  process.exit(1);
});
