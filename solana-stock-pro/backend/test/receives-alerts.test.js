import { describe, expect, it } from 'vitest';
import request from 'supertest';
import { createApp } from '../src/app.js';
import { pool } from '../src/db.js';
import { isMadridSummarySunday } from '../src/services/notifications.js';
import { insertUser } from './helpers/users.js';

const app = createApp();

async function loginAdmin(email) {
  await insertUser(pool, {
    email,
    password: 'ValidPass12',
    role: 'admin',
    passwordResetRequired: false,
  });
  const agent = request.agent(app);
  const login = await agent.post('/api/auth/login').send({ email, password: 'ValidPass12' });
  expect(login.status).toBe(200);
  return agent;
}

describe('receives_alerts', () => {
  it('lists and patches receivesAlerts on admin users', async () => {
    const agent = await loginAdmin('alerts-admin@example.com');
    const list = await agent.get('/api/users');
    expect(list.status).toBe(200);
    const self = list.body.users.find((u) => u.email === 'alerts-admin@example.com');
    expect(self).toBeTruthy();
    expect(self.receivesAlerts).toBe(true);

    const patch = await agent.patch(`/api/users/${self.id}`).send({ receivesAlerts: false });
    expect(patch.status).toBe(200);
    expect(patch.body.user.receivesAlerts).toBe(false);
  });

  it('treats Sunday 00:30 Madrid as summary Sunday', () => {
    // domingo 6 de diciembre de 2026, 00:30 Europe/Madrid (CET)
    const at = new Date('2026-12-05T23:30:00.000Z');
    expect(isMadridSummarySunday(at)).toBe(true);
    // sábado 5 de diciembre de 2026, 00:30 Madrid
    const sat = new Date('2026-12-04T23:30:00.000Z');
    expect(isMadridSummarySunday(sat)).toBe(false);
  });
});
