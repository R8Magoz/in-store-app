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
});
