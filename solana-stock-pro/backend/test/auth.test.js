import { describe, expect, it } from 'vitest';
import request from 'supertest';
import { createApp } from '../src/app.js';
import { pool } from '../src/db.js';
import { insertUser } from './helpers/users.js';

const app = createApp();

describe('POST /api/auth/login', () => {
  it('logs in with valid credentials', async () => {
    await insertUser(pool, {
      email: 'ok@example.com',
      password: 'ValidPass12',
      role: 'admin',
      passwordResetRequired: false,
    });

    const res = await request(app).post('/api/auth/login').send({
      email: 'ok@example.com',
      password: 'ValidPass12',
    });

    expect(res.status).toBe(200);
    expect(res.body.user).toMatchObject({
      email: 'ok@example.com',
      role: 'admin',
      passwordResetRequired: false,
    });
    expect(res.headers['set-cookie']).toBeTruthy();
  });

  it('rejects wrong password', async () => {
    await insertUser(pool, {
      email: 'wrong@example.com',
      password: 'ValidPass12',
      role: 'user',
    });

    const res = await request(app).post('/api/auth/login').send({
      email: 'wrong@example.com',
      password: 'NotThePassword',
    });

    expect(res.status).toBe(401);
    expect(res.body.error).toBe('Credenciales incorrectas');
  });

  it('rejects inactive user', async () => {
    await insertUser(pool, {
      email: 'inactive@example.com',
      password: 'ValidPass12',
      role: 'user',
      isActive: false,
    });

    const res = await request(app).post('/api/auth/login').send({
      email: 'inactive@example.com',
      password: 'ValidPass12',
    });

    expect(res.status).toBe(401);
    expect(res.body.error).toBe('Credenciales incorrectas');
  });
});

describe('password_reset_required', () => {
  it('forces change-password then clears the flag', async () => {
    await insertUser(pool, {
      email: 'reset@example.com',
      password: 'TempPass123',
      role: 'user',
      passwordResetRequired: true,
    });

    const agent = request.agent(app);

    const login = await agent.post('/api/auth/login').send({
      email: 'reset@example.com',
      password: 'TempPass123',
    });
    expect(login.status).toBe(200);
    expect(login.body.user.passwordResetRequired).toBe(true);

    const meBefore = await agent.get('/api/auth/me');
    expect(meBefore.status).toBe(200);
    expect(meBefore.body.user.passwordResetRequired).toBe(true);

    const change = await agent.post('/api/auth/change-password').send({
      currentPassword: 'TempPass123',
      newPassword: 'NewSecure99',
    });
    expect(change.status).toBe(200);
    expect(change.body.user.passwordResetRequired).toBe(false);

    const meAfter = await agent.get('/api/auth/me');
    expect(meAfter.status).toBe(200);
    expect(meAfter.body.user.passwordResetRequired).toBe(false);
  });
});

describe('Modo encargado elevation', () => {
  it('elevates a Tienda session and clears on deelevate', async () => {
    await insertUser(pool, {
      email: 'tienda@example.com',
      password: 'TiendaPass12',
      role: 'user',
      passwordResetRequired: false,
    });
    await insertUser(pool, {
      email: 'encargado@example.com',
      password: 'AdminPass12',
      role: 'admin',
      passwordResetRequired: false,
      fullName: 'Encargado',
    });

    const agent = request.agent(app);
    const login = await agent.post('/api/auth/login').send({
      email: 'tienda@example.com',
      password: 'TiendaPass12',
    });
    expect(login.status).toBe(200);
    expect(login.body.user.role).toBe('user');
    expect(login.body.user.elevated ?? null).toBeNull();

    const denied = await agent.get('/api/users');
    expect(denied.status).toBe(403);

    const elevate = await agent.post('/api/auth/elevate').send({
      email: 'encargado@example.com',
      password: 'AdminPass12',
    });
    expect(elevate.status).toBe(200);
    expect(elevate.body.user.role).toBe('user');
    expect(elevate.body.user.elevated).toMatchObject({
      email: 'encargado@example.com',
      fullName: 'Encargado',
    });

    const users = await agent.get('/api/users');
    expect(users.status).toBe(200);

    const me = await agent.get('/api/auth/me');
    expect(me.body.user.elevated.email).toBe('encargado@example.com');

    const deelevate = await agent.post('/api/auth/deelevate');
    expect(deelevate.status).toBe(200);
    expect(deelevate.body.user.elevated).toBeNull();

    const deniedAgain = await agent.get('/api/users');
    expect(deniedAgain.status).toBe(403);
  });

  it('rejects elevate with a non-admin account', async () => {
    await insertUser(pool, {
      email: 'base@example.com',
      password: 'TiendaPass12',
      role: 'user',
      passwordResetRequired: false,
    });
    await insertUser(pool, {
      email: 'otro@example.com',
      password: 'UserPass1234',
      role: 'user',
      passwordResetRequired: false,
    });

    const agent = request.agent(app);
    await agent.post('/api/auth/login').send({
      email: 'base@example.com',
      password: 'TiendaPass12',
    });

    const elevate = await agent.post('/api/auth/elevate').send({
      email: 'otro@example.com',
      password: 'UserPass1234',
    });
    expect(elevate.status).toBe(401);
    expect(elevate.body.error).toBe('Credenciales de encargado incorrectas');
  });

  it('attributes product updates to the elevated admin, not Tienda', async () => {
    const tienda = await insertUser(pool, {
      email: 'tienda-attr@example.com',
      password: 'TiendaPass12',
      role: 'user',
      passwordResetRequired: false,
    });
    const admin = await insertUser(pool, {
      email: 'admin-attr@example.com',
      password: 'AdminPass12',
      role: 'admin',
      passwordResetRequired: false,
    });

    const unit = await pool.query(
      `INSERT INTO units (name, abrev, sort_order) VALUES ('Litros', 'L', 0) RETURNING id`,
    );
    const product = await pool.query(
      `INSERT INTO products (name, unit_base_id, min_stock, target_stock, count_frequency)
       VALUES ('Aceite test', $1, 1, 4, 'daily') RETURNING id`,
      [unit.rows[0].id],
    );

    const agent = request.agent(app);
    await agent.post('/api/auth/login').send({
      email: 'tienda-attr@example.com',
      password: 'TiendaPass12',
    });
    const elevate = await agent.post('/api/auth/elevate').send({
      email: 'admin-attr@example.com',
      password: 'AdminPass12',
    });
    expect(elevate.status).toBe(200);

    const patch = await agent.patch(`/api/products/${product.rows[0].id}`).send({
      minStock: 7,
    });
    expect(patch.status).toBe(200);

    const { rows: products } = await pool.query(`SELECT updated_by, min_stock FROM products WHERE id = $1`, [
      product.rows[0].id,
    ]);
    expect(Number(products[0].min_stock)).toBe(7);
    expect(products[0].updated_by).toBe(admin.id);
    expect(products[0].updated_by).not.toBe(tienda.id);

    const { rows: audits } = await pool.query(
      `SELECT actor_user_id FROM audit_logs
       WHERE entity_id = $1 AND action = 'product_updated'
       ORDER BY created_at DESC LIMIT 1`,
      [product.rows[0].id],
    );
    expect(audits[0]?.actor_user_id).toBe(admin.id);
  });

  it('blocks elevated admin from mutating the Tienda user row via /users', async () => {
    const tienda = await insertUser(pool, {
      email: 'tienda-protect@example.com',
      password: 'TiendaPass12',
      role: 'user',
      passwordResetRequired: false,
    });
    await insertUser(pool, {
      email: 'admin-protect@example.com',
      password: 'AdminPass12',
      role: 'admin',
      passwordResetRequired: false,
    });

    const agent = request.agent(app);
    await agent.post('/api/auth/login').send({
      email: 'tienda-protect@example.com',
      password: 'TiendaPass12',
    });
    await agent.post('/api/auth/elevate').send({
      email: 'admin-protect@example.com',
      password: 'AdminPass12',
    });

    const msg = 'Gestiona la cuenta Tienda desde una sesión de administrador.';

    const rolePatch = await agent.patch(`/api/users/${tienda.id}`).send({ role: 'admin' });
    expect(rolePatch.status).toBe(403);
    expect(rolePatch.body.error).toBe(msg);

    const activePatch = await agent.patch(`/api/users/${tienda.id}`).send({ isActive: false });
    expect(activePatch.status).toBe(403);
    expect(activePatch.body.error).toBe(msg);

    const reset = await agent.post(`/api/users/${tienda.id}/reset-password`).send({
      newPassword: 'NuevaClave99',
    });
    expect(reset.status).toBe(403);
    expect(reset.body.error).toBe(msg);
  });

  it('Tienda change-password and logout require elevation (403 without)', async () => {
    await insertUser(pool, {
      email: 'tienda-gate@example.com',
      password: 'TiendaPass12',
      role: 'user',
      passwordResetRequired: false,
    });
    await insertUser(pool, {
      email: 'admin-gate@example.com',
      password: 'AdminPass12',
      role: 'admin',
      passwordResetRequired: false,
    });

    const agent = request.agent(app);
    await agent.post('/api/auth/login').send({
      email: 'tienda-gate@example.com',
      password: 'TiendaPass12',
    });

    const changeDenied = await agent.post('/api/auth/change-password').send({
      currentPassword: 'TiendaPass12',
      newPassword: 'NuevaClave99',
    });
    expect(changeDenied.status).toBe(403);
    expect(changeDenied.body.error).toMatch(/modo encargado/i);

    const logoutDenied = await agent.post('/api/auth/logout');
    expect(logoutDenied.status).toBe(403);
    expect(logoutDenied.body.error).toMatch(/modo encargado/i);

    await agent.post('/api/auth/elevate').send({
      email: 'admin-gate@example.com',
      password: 'AdminPass12',
    });

    const changeOk = await agent.post('/api/auth/change-password').send({
      currentPassword: 'TiendaPass12',
      newPassword: 'NuevaClave99',
    });
    expect(changeOk.status).toBe(200);
    expect(changeOk.body.user.elevated?.email).toBe('admin-gate@example.com');

    const logoutOk = await agent.post('/api/auth/logout');
    expect(logoutOk.status).toBe(200);
  });

  it('clears elevation when the elevated admin is deactivated', async () => {
    await insertUser(pool, {
      email: 'tienda-clear@example.com',
      password: 'TiendaPass12',
      role: 'user',
      passwordResetRequired: false,
    });
    const admin = await insertUser(pool, {
      email: 'admin-clear@example.com',
      password: 'AdminPass12',
      role: 'admin',
      passwordResetRequired: false,
    });
    await insertUser(pool, {
      email: 'admin-other@example.com',
      password: 'AdminPass12',
      role: 'admin',
      passwordResetRequired: false,
    });

    const agent = request.agent(app);
    await agent.post('/api/auth/login').send({
      email: 'tienda-clear@example.com',
      password: 'TiendaPass12',
    });
    await agent.post('/api/auth/elevate').send({
      email: 'admin-clear@example.com',
      password: 'AdminPass12',
    });
    expect((await agent.get('/api/users')).status).toBe(200);

    await pool.query(`UPDATE users SET is_active = false WHERE id = $1`, [admin.id]);

    const denied = await agent.get('/api/users');
    expect(denied.status).toBe(403);
  });
});
