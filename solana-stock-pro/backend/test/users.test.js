import { describe, expect, it } from 'vitest';
import request from 'supertest';
import { createApp } from '../src/app.js';
import { pool } from '../src/db.js';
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
