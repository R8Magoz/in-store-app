# SOLANA Stock Pro — Agent notes

Spanish-language **stock** app. Roles: `admin` | `user`.

## Stack

- **Backend**: Node (ESM) + Express + PostgreSQL + Argon2id sessions
- **Frontend**: Vite + React + TypeScript + Tailwind (SOLANA tokens)
- **Auth**: cookie session (`solana.sid`); admin manages users; user portal at `/tienda`
- **Tests**: Vitest + Supertest (backend); Playwright smoke under `tests/e2e/`

## Commands (from `solana-stock-pro/`)

```bash
npm run check          # frontend typecheck+build + backend syntax + Vitest
npm test               # backend Vitest only (also included in check; suite is <60s)
npm run test:e2e       # Playwright smoke (needs migrate/seed + running stack via config)
cd backend && npm run migrate && npm run seed && npm run dev
cd frontend && npm run dev    # Vite; proxies /api
cd frontend && npm run build
```

Backend tests use `TEST_DATABASE_URL` (default `…/solana_stock_test`), migrate once in Vitest globalSetup, and truncate via `backend/test/helpers/` (test-only — never import from `src/`).

Env: `DATABASE_URL`, `TEST_DATABASE_URL`, `SESSION_SECRET`, `CORS_ORIGIN`, `INITIAL_ADMIN_*`, `VITE_API_BASE`.

## Folder map

```
solana-stock-pro/
  AGENTS.md
  package.json          # check, test, test:e2e
  playwright.config.ts
  tests/e2e/            # Playwright smoke
  backend/              # API, migrations/, src/, test/
  frontend/             # Vite app, src/api, pages, components
  docs/prototype/       # READ-ONLY functional HTML spec
```

## Hard rules

- **`docs/prototype/` is a read-only functional spec — never edit or import from it.**
- Product code lives in `frontend/` + `backend/` only.
- Spanish UI and API error messages; no scope creep; atomic commits.
- Stock quantities (when implemented) come from the movements ledger, never a stored stock column.
