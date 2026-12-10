import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import request from 'supertest';
import { createApp } from '../src/app.js';
import { pool } from '../src/db.js';
import { config } from '../src/config.js';
import { insertUser } from './helpers/users.js';

const app = createApp();

describe('GET /api/users', () => {
  it('returns 403 for role user', async () => {
    await insertUser(pool, {
      email: 'shop@example.com',
      password: 'ValidPass12',
      role: 'user',
      passwordResetRequired: false,
    });

    const agent = request.agent(app);
    const login = await agent.post('/api/auth/login').send({
      email: 'shop@example.com',
      password: 'ValidPass12',
    });
    expect(login.status).toBe(200);

    const res = await agent.get('/api/users');
    expect(res.status).toBe(403);
    expect(res.body.error).toBe('No autorizado');
  });

  it('allows admin to list users', async () => {
    await insertUser(pool, {
      email: 'admin@example.com',
      password: 'ValidPass12',
      role: 'admin',
      passwordResetRequired: false,
    });

    const agent = request.agent(app);
    await agent.post('/api/auth/login').send({
      email: 'admin@example.com',
      password: 'ValidPass12',
    });

    const res = await agent.get('/api/users');
    expect(res.status).toBe(200);
    expect(Array.isArray(res.body.users)).toBe(true);
    expect(res.body.users.length).toBeGreaterThanOrEqual(1);
  });
});

describe('test mode default password (0000)', () => {
  const ADMIN_ERROR = 'Los administradores necesitan una contraseña de al menos 10 caracteres';
  let prevMode;
  let prevPolicy;

  beforeEach(() => {
    prevMode = config.authTestMode;
    prevPolicy = config.passwordPolicy;
    config.authTestMode = true;
    config.passwordPolicy = { minLength: 4, defaultPassword: '0000' };
  });

  afterEach(() => {
    config.authTestMode = prevMode;
    config.passwordPolicy = prevPolicy;
  });

  async function adminAgent() {
    await insertUser(pool, {
      email: 'tm-admin@example.com',
      password: 'ValidPass12',
      role: 'admin',
      passwordResetRequired: false,
    });
    const agent = request.agent(app);
    const login = await agent
      .post('/api/auth/login')
      .send({ email: 'tm-admin@example.com', password: 'ValidPass12' });
    expect(login.status).toBe(200);
    return agent;
  }

  async function loginAs(email, password) {
    return request.agent(app).post('/api/auth/login').send({ email, password });
  }

  it('user created without password gets 0000 and must change it on first login', async () => {
    const agent = await adminAgent();
    const res = await agent
      .post('/api/users')
      .send({ fullName: 'Tienda', email: 'tm-shop@example.com', password: '', role: 'user' });
    expect(res.status).toBe(201);
    expect(res.body.user.passwordResetRequired).toBe(true);

    const login = await loginAs('tm-shop@example.com', '0000');
    expect(login.status).toBe(200);
    expect(login.body.user.passwordResetRequired).toBe(true);
  });

  it('admin cannot be created without a password of at least 10 characters', async () => {
    const agent = await adminAgent();
    for (const password of [undefined, '', '0000', 'Corta123']) {
      const res = await agent
        .post('/api/users')
        .send({ fullName: 'Otro admin', email: 'tm-admin2@example.com', password, role: 'admin' });
      expect(res.status).toBe(400);
      expect(res.body.error).toBe(ADMIN_ERROR);
    }
    const ok = await agent
      .post('/api/users')
      .send({ fullName: 'Otro admin', email: 'tm-admin2@example.com', password: 'Larga12345', role: 'admin' });
    expect(ok.status).toBe(201);
    expect(ok.body.user.passwordResetRequired).toBe(true);
  });

  it('reset without password: 0000 for a user (forced change), refused for an admin', async () => {
    const agent = await adminAgent();
    const shop = await insertUser(pool, {
      email: 'tm-shop2@example.com',
      password: 'ValidPass12',
      role: 'user',
      passwordResetRequired: false,
    });
    const other = await insertUser(pool, {
      email: 'tm-admin3@example.com',
      password: 'ValidPass12',
      role: 'admin',
      passwordResetRequired: false,
    });

    const userReset = await agent.post(`/api/users/${shop.id}/reset-password`).send({ newPassword: '' });
    expect(userReset.status).toBe(200);
    const login = await loginAs('tm-shop2@example.com', '0000');
    expect(login.status).toBe(200);
    expect(login.body.user.passwordResetRequired).toBe(true);

    const adminReset = await agent.post(`/api/users/${other.id}/reset-password`).send({ newPassword: '' });
    expect(adminReset.status).toBe(400);
    expect(adminReset.body.error).toBe(ADMIN_ERROR);
    const stillOld = await loginAs('tm-admin3@example.com', 'ValidPass12');
    expect(stillOld.status).toBe(200);
  });
});
