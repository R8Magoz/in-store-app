# Plan: Free staging (Render + Cloudflare Pages)

Branch: `cursor/stock-staging-655c` · One commit per item · **Do not touch `solana-deploy/`**

## Goal

Mirror Solana’s free staging: frontend on Cloudflare Pages, API + Postgres on Render Free. Staging URL: `https://solana-stock.pages.dev` → proxies `/api` to Render.

## Architecture

```
Browser → Pages (SPA + Function /api/*) → Render web (Express) → Render Postgres
                X-Proxy-Secret + X-Client-IP
```

## Items

### 1. `render.yaml` (repo root Blueprint)

- Comment: FREE TIER ONLY warnings (DB 30d, sleep 15m)
- DB `solana-stock-db` plan free, Postgres 16
- Web `solana-stock-api` plan free, `rootDir: solana-stock-pro/backend`, migrate+seed+start, `/api/health`
- Env: DATABASE_URL from DB; SESSION_SECRET + PROXY_SHARED_SECRET generateValue; NODE_ENV=staging; AUTH_TEST_MODE=true; COOKIE_SECURE/TRUST_PROXY; admin email; CORS_ORIGIN pages.dev; INITIAL_ADMIN_PASSWORD=0000 (test mode)

### 2. Backend hardening

- `GET /api/health` → `{ ok, db, testMode }` (SELECT 1); no auth
- Cookie: no Domain; SameSite=lax; Secure from COOKIE_SECURE (already)
- Rate limiter: if `X-Proxy-Secret === PROXY_SHARED_SECRET` key by `X-Client-IP`, else `req.ip`
- Vitest: fake proxy secret must not honor X-Client-IP
- Keep `createApp` + `index.js` in sync (prefer createApp for listen)

### 3. Pages Function `frontend/functions/api/[[path]].ts`

- Forward method/path/query/body/headers to `API_ORIGIN`
- Inject X-Proxy-Secret + X-Client-IP (CF-Connecting-IP); strip client copies
- Pass through status, body, all Set-Cookie; 100s timeout

### 4. `_headers` CSP + `_redirects` SPA

- CSP: self, Google fonts, youtube-nocookie + vimeo frame-src, img self https data
- `_redirects`: `/* /index.html 200` (Functions win for /api)

### 5. Relative `/api`

- Keep `VITE_API_BASE` empty/unset in staging; client already defaults to `''`

### 6. Cold-start UX

- On load probe `/api/health`; after 3s show branded “Despertando el servidor…” card + spinner; retry until ok

### 7. README section

- Click-steps Render Blueprint + Cloudflare Pages; env copy list; 30-day DB recreate; “contraseñas 0000: solo datos inventados”

## Acceptance checks

- `grep plan: render.yaml` → only `free`
- Local wrangler pages dev + API: login via proxy, cookie on Pages origin
- Fake X-Proxy-Secret ignored for client IP
- `npm run check` + CI green
