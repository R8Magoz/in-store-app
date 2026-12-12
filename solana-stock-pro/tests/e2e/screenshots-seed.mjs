/**
 * Prepare isolated test DB for design-review screenshots.
 * Uses real menu-v4 product names already seeded; no "E2E…" labels.
 */
import pg from 'pg';

const KEEP_DAILY = [
  'Harina de fuerza',
  'Stracciatella',
  'Aceite de oliva virgen extra',
  'Sal',
  'Azúcar',
  'Yogur griego',
  'Croissant',
  'Burrata de búfala',
  'Tomate',
  'Garbanzo seco',
  'Pan de masa madre',
  'Aceite para freír',
];

const PHOTO_URLS = {
  'Harina de fuerza': '/logo.png',
  'Aceite de oliva virgen extra': '/icon-192.png',
  'Yogur griego': '/apple-touch-icon.png',
};

/** Stable Inactivos fixture (menu-v4); must not be in KEEP_DAILY. */
const INACTIVE_FIXTURE = 'Aceituna negra';

async function ensureEmployee(pool, name) {
  const existing = await pool.query(
    `SELECT id FROM employees WHERE lower(trim(name)) = lower(trim($1))`,
    [name],
  );
  if (existing.rowCount) {
    await pool.query(`UPDATE employees SET is_active = TRUE WHERE id = $1`, [existing.rows[0].id]);
    return existing.rows[0].id;
  }
  const { rows } = await pool.query(`INSERT INTO employees (name) VALUES ($1) RETURNING id`, [name]);
  return rows[0].id;
}

async function closedSession(pool, { employeeId, employeeName, startedAt, closedAt, firstSentAt, revision, lines, corrections }) {
  const { rows } = await pool.query(
    `INSERT INTO count_sessions (
       status, started_at, closed_at, submitted_at, first_submitted_at, revision,
       counted_by_employee_id, counted_by_name
     ) VALUES (
       'cerrado', $1, $2, $2, $6, $3, $4, $5
     ) RETURNING id`,
    // first_submitted_at: the first send; submitted_at moves with a correction.
    [startedAt, closedAt, revision, employeeId, employeeName, firstSentAt ?? closedAt],
  );
  const sessionId = rows[0].id;
  for (const line of lines) {
    await pool.query(
      `INSERT INTO count_lines (
         session_id, product_id, counted_qty, expected_qty, submitted_qty,
         reviewed, reviewed_at
       ) VALUES ($1, $2, $3, $4, $3, TRUE, $5)`,
      [sessionId, line.productId, line.countedQty, line.expectedQty ?? line.countedQty, closedAt],
    );
  }
  for (const c of corrections || []) {
    await pool.query(
      `INSERT INTO count_corrections (
         session_id, product_id, old_qty, new_qty, employee_id, employee_name, created_at
       ) VALUES ($1, $2, $3, $4, $5, $6, $7)`,
      [sessionId, c.productId, c.oldQty, c.newQty, employeeId, employeeName, closedAt],
    );
  }
  return sessionId;
}

export async function seedScreenshotData(connectionString) {
  const pool = new pg.Pool({ connectionString });
  const notes = [];
  try {
    await pool.query(
      `UPDATE count_sessions SET status = 'cancelado' WHERE status IN ('abierto', 'cerrado')`,
    );

    const { rows: products } = await pool.query(
      `SELECT id, name, COALESCE(min_stock, 0)::float8 AS min_stock FROM products WHERE is_active = TRUE`,
    );
    const keep = new Set(KEEP_DAILY);
    const daily = [];
    let order = 0;
    for (const p of products) {
      if (keep.has(p.name)) {
        order += 1;
        await pool.query(
          `UPDATE products SET compulsory_days = '{1,2,3,4,5,6,7}', count_order = $2, is_active = TRUE
           WHERE id = $1`,
          [p.id, order],
        );
        const photo = PHOTO_URLS[p.name];
        if (photo) await pool.query(`UPDATE products SET img_url = $2 WHERE id = $1`, [p.id, photo]);
        daily.push(p);
      } else {
        await pool.query(
          // Every active product appears in every count; the rest are always optional.
          `UPDATE products SET compulsory_days = '{}' WHERE id = $1`,
          [p.id],
        );
      }
    }
    notes.push(`Daily Conteo products: ${daily.length} real menu-v4 names.`);

    await pool.query(
      `UPDATE products SET min_stock = 10
       WHERE name IN ('Harina de fuerza', 'Stracciatella', 'Croissant') AND is_active = TRUE`,
    );

    // Exact ledger balances for daily products (wipe ALL prior movements on test DB).
    for (const p of daily) {
      await pool.query(`DELETE FROM stock_movements WHERE product_id = $1`, [p.id]);
      // quantity <> 0 on stock_movements; Croissant/Harina/Stracciatella stay below min_stock=10.
      const qty =
        p.name === 'Harina de fuerza' || p.name === 'Stracciatella'
          ? 3
          : p.name === 'Croissant'
            ? 1
            : 12;
      await pool.query(
        `INSERT INTO stock_movements (product_id, quantity, type, reason, occurred_at)
         VALUES ($1, $2, 'inicial', 'screenshot seed', now() - interval '4 days')`,
        [p.id, qty],
      );
    }

    const anaId = await ensureEmployee(pool, 'Ana García');
    const marcId = await ensureEmployee(pool, 'Marc López');
    const claraId = await ensureEmployee(pool, 'Clara Ruiz');
    await pool.query(
      `UPDATE employees SET is_active = FALSE
       WHERE is_active = TRUE AND id <> ALL($1::uuid[])`,
      [[anaId, marcId, claraId]],
    );
    notes.push('Employees: Ana García, Marc López, Clara Ruiz.');

    await pool.query(`UPDATE app_settings SET store_name = 'Solana (Vilanova)' WHERE id = 1`);
    notes.push('Store name: Solana (Vilanova) for Copiar lista.');

    // Enrich a real supplier with contact details + preferred links for Resumen / Absorber.
    const { rows: suppliers } = await pool.query(
      `SELECT id, name FROM suppliers WHERE is_active = TRUE ORDER BY lower(name) LIMIT 8`,
    );
    const primarySupplier =
      suppliers.find((s) => /B-Grup/i.test(s.name)) || suppliers[0] || null;
    const mergeTarget =
      suppliers.find((s) => s.id !== primarySupplier?.id && /Mercabarna|Makro|Cash/i.test(s.name)) ||
      suppliers.find((s) => s.id !== primarySupplier?.id) ||
      null;
    if (primarySupplier) {
      await pool.query(
        `UPDATE suppliers
         SET contact_name = 'Laura Vidal',
             phone = '+34 934 000 111',
             whatsapp = '+34 934 000 111',
             email = 'pedidos@bgrup.example',
             website = 'https://bgrup.example',
             order_notes = 'Entrega martes y viernes. Pedido mínimo 1 palé.',
             updated_at = now()
         WHERE id = $1`,
        [primarySupplier.id],
      );
      notes.push(`Supplier contact: ${primarySupplier.name} (Laura Vidal, phone/WhatsApp/email).`);
    }
    if (mergeTarget) {
      await pool.query(
        `UPDATE suppliers
         SET contact_name = COALESCE(NULLIF(contact_name, ''), 'Duplicado demo'),
             phone = COALESCE(NULLIF(phone, ''), '+34 933 111 222'),
             updated_at = now()
         WHERE id = $1`,
        [mergeTarget.id],
      );
      notes.push(`Absorber candidate: ${mergeTarget.name} → ${primarySupplier?.name || '—'}.`);
    }

    // Preferred supplier + pack format on below-min daily products for Resumen “Copiar lista”.
    for (const p of daily) {
      if (!primarySupplier) break;
      if (!['Harina de fuerza', 'Stracciatella', 'Croissant'].includes(p.name)) continue;
      const format =
        p.name === 'Croissant' ? 'Caja 30 ud' : p.name === 'Stracciatella' ? 'Tarrina 500 g' : 'Saco 25 kg';
      const conversion = p.name === 'Croissant' ? 30 : p.name === 'Stracciatella' ? 0.5 : 25;
      const existing = await pool.query(
        `SELECT id FROM product_suppliers WHERE product_id = $1 AND supplier_id = $2`,
        [p.id, primarySupplier.id],
      );
      await pool.query(
        `UPDATE product_suppliers SET is_preferred = FALSE, updated_at = now()
         WHERE product_id = $1 AND is_preferred = TRUE AND supplier_id <> $2`,
        [p.id, primarySupplier.id],
      );
      if (existing.rowCount) {
        await pool.query(
          `UPDATE product_suppliers
           SET is_preferred = TRUE, purchase_format = $3, conversion_to_base = $4, purchase_multiple = 1,
               updated_at = now()
           WHERE product_id = $1 AND supplier_id = $2`,
          [p.id, primarySupplier.id, format, conversion],
        );
      } else {
        await pool.query(
          `INSERT INTO product_suppliers (
             product_id, supplier_id, purchase_format, conversion_to_base, purchase_multiple, is_preferred
           ) VALUES ($1, $2, $3, $4, 1, TRUE)`,
          [p.id, primarySupplier.id, format, conversion],
        );
      }
    }
    if (primarySupplier) {
      notes.push(`Preferred packs on Harina/Stracciatella/Croissant → ${primarySupplier.name}.`);
    }

    const byName = Object.fromEntries(daily.map((p) => [p.name, p]));
    const harina = byName['Harina de fuerza'];
    const aceite = byName['Aceite de oliva virgen extra'];
    const huevos = byName['Croissant']; // approved list 2026-12: Croissant replaces Huevos
    // Leave one daily product out of history so Conteo shows “Sin registro anterior”.
    const sinRegistroName = 'Aceite para freír';

    const lineFor = (product, countedQty, expectedQty) =>
      product
        ? { productId: product.id, countedQty, expectedQty: expectedQty ?? countedQty }
        : null;

    const historyProducts = daily.filter((p) => p.name !== sinRegistroName);

    // Older finished counts (for Historial list + Último).
    await closedSession(pool, {
      employeeId: anaId,
      employeeName: 'Ana García',
      startedAt: new Date(Date.now() - 3 * 86400_000).toISOString(),
      closedAt: new Date(Date.now() - 3 * 86400_000 + 3600_000).toISOString(),
      revision: 1,
      lines: historyProducts
        .map((p) => lineFor(p, p.name === 'Croissant' ? 2 : 8, 10))
        .filter(Boolean),
    });

    await closedSession(pool, {
      employeeId: marcId,
      employeeName: 'Marc López',
      startedAt: new Date(Date.now() - 2 * 86400_000).toISOString(),
      closedAt: new Date(Date.now() - 2 * 86400_000 + 3600_000).toISOString(),
      revision: 1,
      lines: historyProducts.map((p) => lineFor(p, 7, 8)).filter(Boolean),
    });

    // Corrected count (revision 2 + correction rows).
    if (harina && aceite) {
      await closedSession(pool, {
        employeeId: anaId,
        employeeName: 'Ana García',
        startedAt: new Date(Date.now() - 1 * 86400_000).toISOString(),
        // First sent an hour after it was started, corrected an hour later.
        firstSentAt: new Date(Date.now() - 1 * 86400_000 + 3600_000).toISOString(),
        closedAt: new Date(Date.now() - 1 * 86400_000 + 7200_000).toISOString(),
        revision: 2,
        lines: historyProducts
          .map((p) => {
            if (p.id === harina.id) return lineFor(p, 8, 4);
            if (p.id === aceite.id) return lineFor(p, 5, 2);
            return lineFor(p, 6, 6);
          })
          .filter(Boolean),
        corrections: [
          { productId: harina.id, oldQty: 4, newQty: 8 },
          ...(huevos ? [{ productId: huevos.id, oldQty: 1, newQty: 6 }] : []),
        ],
      });
      notes.push('Three closed counts; one Corregido with count_corrections.');
      notes.push(`Excluded “${sinRegistroName}” from history for Sin registro anterior.`);
    }

    // Stable inactive fixture for Ajustes → Inactivos (idempotent across reruns).
    await pool.query(
      `UPDATE products SET is_active = TRUE
       WHERE is_active = FALSE AND name <> ALL($1::text[]) AND name <> $2`,
      [KEEP_DAILY, INACTIVE_FIXTURE],
    );
    const inactive = await pool.query(
      `UPDATE products SET is_active = FALSE
       WHERE name = $1
       RETURNING name`,
      [INACTIVE_FIXTURE],
    );
    if (inactive.rowCount) {
      notes.push(`Inactive product for Inactivos tab: ${inactive.rows[0].name}`);
    } else {
      notes.push(`Inactive fixture “${INACTIVE_FIXTURE}” missing from catalogue.`);
    }

    return { notes, dailyNames: daily.map((d) => d.name) };
  } finally {
    await pool.end();
  }
}
