/**
 * Cloudflare Worker cron: POST /api/internal/process-emails every 5 minutes, all day.
 * The backend decides what is due from Ajustes, Email diario. Retries once after 60s on 5xx/timeout.
 *
 * Auth: CRON_SHARED_SECRET via X-Cron-Secret (not PROXY_SHARED_SECRET — Pages injects that).
 * Deploy: see solana-stock-pro/README.md (you run wrangler; the agent does not).
 */

async function postProcess(env, attempt = 1) {
  const origin = String(env.API_ORIGIN || '').replace(/\/$/, '');
  const secret = env.CRON_SHARED_SECRET;
  if (!origin || !secret) {
    console.error('[email-cron] API_ORIGIN o CRON_SHARED_SECRET faltan');
    return { ok: false, error: 'config' };
  }
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 25_000);
  try {
    const res = await fetch(`${origin}/api/internal/process-emails`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'X-Cron-Secret': secret,
      },
      body: '{}',
      signal: controller.signal,
    });
    if (res.status >= 500 || res.status === 408) {
      throw new Error(`HTTP ${res.status}`);
    }
    const body = await res.json().catch(() => ({}));
    return { ok: res.ok, status: res.status, body };
  } catch (e) {
    if (attempt === 1) {
      console.warn('[email-cron] fallo, reintento en 60s', e instanceof Error ? e.message : e);
      await new Promise((r) => setTimeout(r, 60_000));
      return postProcess(env, 2);
    }
    return { ok: false, error: e instanceof Error ? e.message : String(e) };
  } finally {
    clearTimeout(timer);
  }
}

export default {
  async scheduled(event, env, ctx) {
    ctx.waitUntil(
      postProcess(env).then((r) => console.info('[email-cron]', JSON.stringify(r))),
    );
  },

  async fetch() {
    return new Response('solana-stock email-cron', { status: 200 });
  },
};
