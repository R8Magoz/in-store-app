import rateLimit from 'express-rate-limit';
import { config } from '../config.js';

/**
 * Behind Cloudflare Pages, all traffic may share one Render edge IP.
 * When the proxy presents PROXY_SHARED_SECRET, rate-limit by X-Client-IP instead.
 * A forged X-Proxy-Secret must not unlock X-Client-IP.
 */
export function clientIpKey(req) {
  const shared = config.proxySharedSecret;
  const presented = req.get('x-proxy-secret');
  if (shared && presented && presented === shared) {
    const clientIp = req.get('x-client-ip');
    if (clientIp && String(clientIp).trim()) {
      return String(clientIp).trim();
    }
  }
  return req.ip || req.socket?.remoteAddress || 'unknown';
}

export const loginRateLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  max: 30,
  standardHeaders: true,
  legacyHeaders: false,
  keyGenerator: (req) => clientIpKey(req),
  // Custom keyGenerator — do not also parse X-Forwarded-For for the key.
  validate: { xForwardedForHeader: false },
  message: { error: 'Demasiados intentos de inicio de sesión. Espera unos minutos.' },
  // Local AUTH_TEST_MODE / Vitest: Playwright logs in many times per suite.
  skip: () => config.authTestMode || process.env.NODE_ENV === 'test',
});
