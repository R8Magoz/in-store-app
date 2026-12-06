import { describe, expect, it } from 'vitest';
import request from 'supertest';
import { createApp } from '../src/app.js';
import { pool } from '../src/db.js';
import { ADMIN_SESSION_MS, TIENDA_SESSION_MS } from '../src/middleware/elevation.js';
import { insertUser } from './helpers/users.js';

const app = createApp();

/** Cookie lifetime from Expires=… (express-session uses Expires, not Max-Age). */
function cookieTtlMs(res) {
  const setCookie = res.headers['set-cookie'];
  const joined = Array.isArray(setCookie) ? setCookie.join('\n') : String(setCookie || '');
  const match = /Expires=([^;]+)/i.exec(joined);
  if (!match) return null;
  const expires = Date.parse(match[1]);
  if (!Number.isFinite(expires)) return null;
  return expires - Date.now();
}

describe('session cookie maxAge by role', () => {
  it('gives Tienda (user) a 90-day cookie and admin a 14-day cookie', async () => {
    await insertUser(pool, {
      email: 'cookie-tienda@example.com',
      password: 'TiendaPass12',
      role: 'user',
      passwordResetRequired: false,
    });
    await insertUser(pool, {
      email: 'cookie-admin@example.com',
      password: 'AdminPass12',
      role: 'admin',
      passwordResetRequired: false,
    });

    const before = Date.now();
    const tienda = await request(app).post('/api/auth/login').send({
      email: 'cookie-tienda@example.com',
      password: 'TiendaPass12',
    });
    expect(tienda.status).toBe(200);
    const tiendaTtl = cookieTtlMs(tienda);
    expect(tiendaTtl).toBeTruthy();
    expect(tiendaTtl).toBeGreaterThan(TIENDA_SESSION_MS - 60_000);
    expect(tiendaTtl).toBeLessThanOrEqual(TIENDA_SESSION_MS + 5_000);

    const admin = await request(app).post('/api/auth/login').send({
      email: 'cookie-admin@example.com',
      password: 'AdminPass12',
    });
    expect(admin.status).toBe(200);
    const adminTtl = cookieTtlMs(admin);
    expect(adminTtl).toBeTruthy();
    expect(adminTtl).toBeGreaterThan(ADMIN_SESSION_MS - 60_000);
    expect(adminTtl).toBeLessThanOrEqual(ADMIN_SESSION_MS + 5_000);
    expect(adminTtl).toBeLessThan(tiendaTtl);
    expect(Date.now() - before).toBeLessThan(10_000);
  });
});
