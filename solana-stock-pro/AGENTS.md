# SOLANA Stock Pro — Agent notes

Spanish-language stock app. Roles: `admin` | `user`. Shop chrome: sticky header with logo + segmented **Conteo | Historial** + gear **Ajustes** (no bottom tab bar, no notification bell, no Tienda “Salir”). Office work lives under **Ajustes** / **Modo encargado** (Oficina shell retired; `/admin/*` redirects to Ajustes). **Recetas** is removed from navigation and routes (`/recetas*` → `/`); guides tables and seed data remain in the DB for later use — do not delete them. No clock-in.

## Stack

- **Backend**: Node (ESM) + Express + PostgreSQL + Argon2id sessions
- **Frontend**: Vite + React + TypeScript + Tailwind (SOLANA tokens)
- **Auth**: cookie session `solana.sid`, `rolling: true`. Tienda (`user`) **90 days**; admin login **14 days**. Modo encargado stores `elevatedAdminId`/`elevatedAt` on the same session (10 min idle; regenerates session id on elevate). Attribution uses `actorUserId(req)`. `requireAdmin` accepts role admin or elevation and re-checks the elevated admin is still active.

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
- Stock quantities come from the movements ledger, never a stored stock column.
- One work package = one branch `cursor/<wp>-b749` = one PR. Never commit product code to `main`.
- **`products.target_stock` is unused.** Keep the column (no destructive migration). Do not expose it in UI, frontend APIs, email, or exports. Order shortfall and “Faltan para el mínimo” use `min_stock` only.
