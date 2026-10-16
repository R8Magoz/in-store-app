import argon2 from 'argon2';
import { pool } from './db.js';
import { assertConfig, config } from './config.js';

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
  await seedGuides(actorId);
  await pool.end();
}

seed().catch((err) => {
  console.error(err);
  process.exit(1);
});
