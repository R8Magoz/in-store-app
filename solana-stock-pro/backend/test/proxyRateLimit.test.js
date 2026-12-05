import { describe, expect, it, afterEach } from 'vitest';
import request from 'supertest';
import { createApp } from '../src/app.js';
import { clientIpKey } from '../src/middleware/rateLimit.js';
import { config } from '../src/config.js';

const app = createApp();

describe('GET /api/health', () => {
  it('returns ok, db and testMode without auth', async () => {
    const res = await request(app).get('/api/health');
    expect(res.status).toBe(200);
    expect(res.body.ok).toBe(true);
    expect(res.body.db).toBe(true);
    expect(typeof res.body.testMode).toBe('boolean');
  });
});

describe('proxy rate-limit key', () => {
  const previous = config.proxySharedSecret;

  afterEach(() => {
    config.proxySharedSecret = previous;
  });

  it('uses X-Client-IP only when X-Proxy-Secret matches', () => {
    config.proxySharedSecret = 'real-shared-secret';
    const req = {
      get: (h) => {
        const k = String(h).toLowerCase();
        if (k === 'x-proxy-secret') return 'real-shared-secret';
        if (k === 'x-client-ip') return '203.0.113.50';
        return undefined;
      },
      ip: '10.0.0.1',
    };
    expect(clientIpKey(req)).toBe('203.0.113.50');
  });

  it('ignores X-Client-IP when X-Proxy-Secret is fake', () => {
    config.proxySharedSecret = 'real-shared-secret';
    const req = {
      get: (h) => {
        const k = String(h).toLowerCase();
        if (k === 'x-proxy-secret') return 'fake-secret';
        if (k === 'x-client-ip') return '203.0.113.99';
        return undefined;
      },
      ip: '10.0.0.1',
    };
    expect(clientIpKey(req)).toBe('10.0.0.1');
  });

  it('session cookie has no Domain and SameSite=Lax', async () => {
    const { insertUser } = await import('./helpers/users.js');
    const { pool } = await import('../src/db.js');
    await insertUser(pool, {
      email: 'cookie@example.com',
      password: 'ValidPass12',
      role: 'user',
      passwordResetRequired: false,
    });
    const res = await request(app).post('/api/auth/login').send({
      email: 'cookie@example.com',
      password: 'ValidPass12',
    });
    expect(res.status).toBe(200);
    const raw = res.headers['set-cookie'];
    const cookies = Array.isArray(raw) ? raw : [raw];
    const sid = cookies.find((c) => String(c).startsWith('solana.sid='));
    expect(sid).toBeTruthy();
    expect(String(sid)).not.toMatch(/Domain=/i);
    expect(String(sid)).toMatch(/SameSite=Lax/i);
  });
});
