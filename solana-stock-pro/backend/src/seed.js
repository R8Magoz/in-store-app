import { pool } from './db.js';
import { assertConfig } from './config.js';
import { seedMenuContent } from './seedMenu.js';

function hasFlag(name) {
  return process.argv.includes(name);
}

async function resolveActorId() {
  const { rows } = await pool.query(
    `SELECT id FROM users WHERE role = 'admin' AND is_active = TRUE ORDER BY created_at ASC LIMIT 1`,
  );
  return rows[0]?.id || null;
}

async function productCount() {
  const { rows } = await pool.query(`SELECT COUNT(*)::int AS c FROM products`);
  return rows[0].c;
}

/**
 * Catalogue seed is first-run-only by default (no products yet).
 * Pass --force-insert-missing to insert rows that are still absent;
 * existing rows are never updated.
 */
async function seed() {
  assertConfig();
  const forceInsertMissing = hasFlag('--force-insert-missing');
  const count = await productCount();

  if (count > 0 && !forceInsertMissing) {
    console.log(
      'Seed del catálogo omitido: ya hay productos. Los datos en vivo solo se editan en la app.',
    );
    console.log('Para insertar solo filas faltantes: npm run seed -- --force-insert-missing');
    await pool.end();
    return;
  }

  if (count > 0 && forceInsertMissing) {
    console.log('Seed insert-only: insertando solo filas faltantes (sin actualizar existentes).');
  } else {
    console.log('Seed del catálogo: base vacía — insertando menú v4.');
  }

  const actorId = await resolveActorId();
  await seedMenuContent(actorId);
  await pool.end();
}

seed().catch((err) => {
  console.error(err);
  process.exit(1);
});
