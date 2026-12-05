# SOLANA Stock Pro — Agent notes

Spanish-language stock app. Roles: `admin` | `user`. Header modes: Tienda and Admin. No clock-in and no recipes.

## Stack

- **Backend**: Node (ESM) + Express + PostgreSQL + Argon2id sessions
- **Frontend**: Vite + React + TypeScript + Tailwind (SOLANA tokens)
- **Auth**: cookie session (`solana.sid`); admin manages users; user portal at `/tienda`

## Commands (from `solana-stock-pro/`)

```bash
npm run check          # typecheck + frontend build + backend syntax check
cd backend && npm run migrate && npm run seed && npm run dev
cd frontend && npm run dev    # Vite; proxies /api
cd frontend && npm run build
```

Env: `DATABASE_URL`, `SESSION_SECRET`, `CORS_ORIGIN`, `INITIAL_ADMIN_*`, `VITE_API_BASE`.

## Folder map

```
solana-stock-pro/
  AGENTS.md
  package.json          # check script
  backend/              # API, migrations/, src/
  frontend/             # Vite app, src/api, pages, components
  docs/prototype/       # READ-ONLY functional HTML spec
```

## Hard rules

- **`docs/prototype/` is a read-only functional spec — never edit or import from it.**
- Product code lives in `frontend/` + `backend/` only.
- Spanish UI and API error messages; no scope creep; atomic commits.
- Stock quantities (when implemented) come from the movements ledger, never a stored stock column.
