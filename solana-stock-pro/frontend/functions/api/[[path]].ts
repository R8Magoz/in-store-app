/**
 * Cloudflare Pages Function: proxy /api/* to the Render API origin.
 * Injects X-Proxy-Secret + X-Client-IP; strips any client-supplied copies.
 * Timeout 100s to tolerate Render free-tier cold starts.
 */

type Env = {
  API_ORIGIN: string;
  PROXY_SHARED_SECRET: string;
};

type PagesContext = {
  request: Request;
  env: Env;
  params: { path?: string | string[] };
};

const PROXY_TIMEOUT_MS = 100_000;

export const onRequest = async (context: PagesContext): Promise<Response> => {
  const { request, env, params } = context;
  const origin = String(env.API_ORIGIN || '').replace(/\/$/, '');
  if (!origin) {
    return new Response(JSON.stringify({ error: 'API_ORIGIN no configurado' }), {
      status: 500,
      headers: { 'Content-Type': 'application/json' },
    });
  }

  const pathParam = params.path;
  const suffix = Array.isArray(pathParam)
    ? pathParam.join('/')
    : pathParam
      ? String(pathParam)
      : '';
  // Cron / internal routes are worker-only — never proxy from the public Pages host.
  if (suffix === 'internal' || suffix.startsWith('internal/')) {
    return new Response(JSON.stringify({ error: 'No encontrado' }), {
      status: 404,
      headers: { 'Content-Type': 'application/json' },
    });
  }
  const incoming = new URL(request.url);
  const target = `${origin}/api/${suffix}${incoming.search}`;

  const headers = new Headers();
  request.headers.forEach((value, key) => {
    const lower = key.toLowerCase();
    if (
      lower === 'x-proxy-secret' ||
      lower === 'x-cron-secret' ||
      lower === 'x-client-ip' ||
      lower === 'host'
    ) {
      return;
    }
    headers.set(key, value);
  });
  headers.set('X-Proxy-Secret', env.PROXY_SHARED_SECRET || '');
  headers.set(
    'X-Client-IP',
    request.headers.get('CF-Connecting-IP') ||
      request.headers.get('cf-connecting-ip') ||
      '',
  );

  const init: RequestInit = {
    method: request.method,
    headers,
    redirect: 'manual',
  };
  if (request.method !== 'GET' && request.method !== 'HEAD') {
    init.body = await request.arrayBuffer();
  }

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), PROXY_TIMEOUT_MS);
  let upstream: Response;
  try {
    upstream = await fetch(target, { ...init, signal: controller.signal });
  } catch (err) {
    clearTimeout(timer);
    const msg = err instanceof Error && err.name === 'AbortError' ? 'Timeout del API' : 'Error de proxy';
    return new Response(JSON.stringify({ error: msg }), {
      status: 504,
      headers: { 'Content-Type': 'application/json' },
    });
  }
  clearTimeout(timer);

  const outHeaders = new Headers();
  upstream.headers.forEach((value, key) => {
    // Skip hop-by-hop / single-value headers that break multi Set-Cookie
    const lower = key.toLowerCase();
    if (lower === 'transfer-encoding' || lower === 'content-encoding') return;
    if (lower === 'set-cookie') return;
    outHeaders.append(key, value);
  });

  // Preserve ALL Set-Cookie headers (session + any others)
  const anyHeaders = upstream.headers as Headers & { getSetCookie?: () => string[] };
  const setCookies =
    typeof anyHeaders.getSetCookie === 'function'
      ? anyHeaders.getSetCookie()
      : upstream.headers.get('set-cookie')
        ? [upstream.headers.get('set-cookie') as string]
        : [];
  for (const c of setCookies) {
    outHeaders.append('Set-Cookie', c);
  }

  return new Response(upstream.body, {
    status: upstream.status,
    statusText: upstream.statusText,
    headers: outHeaders,
  });
};
