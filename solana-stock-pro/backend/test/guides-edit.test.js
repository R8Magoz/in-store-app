import { describe, expect, it } from 'vitest';
import request from 'supertest';
import { createApp } from '../src/app.js';
import { pool } from '../src/db.js';
import { seedMenuContent } from '../src/seedMenu.js';
import { insertUser } from './helpers/users.js';

const app = createApp();

async function adminAgent() {
  await insertUser(pool, {
    email: 'guides-admin@solana.test',
    password: 'ValidPass12',
    role: 'admin',
    passwordResetRequired: false,
  });
  const agent = request.agent(app);
  const login = await agent.post('/api/auth/login').send({
    email: 'guides-admin@solana.test',
    password: 'ValidPass12',
  });
  expect(login.status).toBe(200);
  return agent;
}

describe('recipe edit and review', () => {
  it('saves a recipe with no steps and keeps publish as a separate action', async () => {
    const agent = await adminAgent();
    const created = await agent.post('/api/guides').send({ title: 'Ficha corta', type: 'receta' });
    expect(created.status).toBe(201);
    const guide = created.body.guide;

    const saved = await agent.put(`/api/guides/${guide.id}`).send({
      version: guide.version,
      type: 'receta',
      title: 'Ficha corta',
      summary: 'Solo el gramaje',
      isPublished: true,
      ingredients: [{ freeTextName: 'Pan de pita', quantity: 70, notes: 'horneado', sortOrder: 0 }],
      steps: [{ instruction: '   ' }],
    });
    expect(saved.status).toBe(200);
    expect(saved.body.guide.isPublished).toBe(false);
    expect(saved.body.guide.steps).toHaveLength(0);
    expect(saved.body.guide.ingredients).toHaveLength(1);

    const published = await agent.post(`/api/guides/${guide.id}/publish`).send({ publish: true });
    expect(published.status).toBe(200);
    expect(published.body.guide.isPublished).toBe(true);

    const again = await agent.put(`/api/guides/${guide.id}`).send({
      version: published.body.guide.version,
      type: 'receta',
      title: 'Ficha corta',
      summary: 'Corregida',
      isPublished: false,
      ingredients: [{ freeTextName: 'Pan de pita', quantity: 70, sortOrder: 0 }],
      steps: [],
    });
    expect(again.status).toBe(200);
    expect(again.body.guide.isPublished).toBe(true);
    expect(again.body.guide.summary).toBe('Corregida');
  });

  it('does not overwrite a recipe or a product after someone edits it', async () => {
    await seedMenuContent(null);
    const before = await pool.query(
      `SELECT title, is_published, yield_qty::float8 AS yield_qty
       FROM guides WHERE slug = 'hummus'`,
    );
    expect(before.rows[0].title).toBe('Hummus');
    expect(before.rows[0].is_published).toBe(false);
    expect(before.rows[0].yield_qty).toBe(1);

    await pool.query(
      `UPDATE guides SET title = 'Hummus de la casa', edited_at = now() WHERE slug = 'hummus'`,
    );
    await pool.query(
      `UPDATE products SET name = 'AOVE de la casa', edited_at = now()
       WHERE lower(trim(name)) = lower(trim('Aceite de oliva virgen extra'))`,
    );

    await seedMenuContent(null);

    const guide = await pool.query(`SELECT title FROM guides WHERE slug = 'hummus'`);
    expect(guide.rows[0].title).toBe('Hummus de la casa');
    const oil = await pool.query(`SELECT name FROM products WHERE name = 'AOVE de la casa'`);
    expect(oil.rows).toHaveLength(1);
    const restored = await pool.query(
      `SELECT id FROM products WHERE lower(trim(name)) = lower(trim('Aceite de oliva virgen extra'))`,
    );
    expect(restored.rows).toHaveLength(0);
  });
});
