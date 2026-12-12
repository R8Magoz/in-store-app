# SOLANA Stock Pro — Agent notes

Spanish-language stock app. Roles: `admin` | `user`. Shop chrome: one sticky header for every page and account, logo + segmented **Conteo | Historial | Admin** + the Madrid date and time at the right edge (`HeaderClock`, "Viernes 11 dic, 22:48"; "Vie 11 dic" on phones; no date line under page titles) (no gear, no bottom tab bar, no notification bell, no Tienda “Salir”). Everyone lands on Conteo, admins included. Office work lives under **Admin** (`/admin/*`, `AdminLayout`: the same header, the name or "Modo encargado: {nombre}, N min" above a sidebar menu). Admin menu: Control de stock (the Admin landing page, `/admin/control`) and Tendencias (`/admin/tendencias`), a divider, then Productos, Unidades y familias, Empleados, Proveedores, Usuarios, Email diario, Conteos, Exportar a Excel, Contraseña, Cerrar sesión. The Tienda account's Admin tab asks for an admin email and password (Modo encargado) and then opens Control de stock; leaving Admin through Conteo or Historial ends Modo encargado. Old `/ajustes/*` routes redirect to `/admin/*`, and `/panel` and `/admin/panel` to `/admin/control`; `/admin/resumen` (old Resumen de pedido) redirects there too. **Hidden from nav** (routes redirect to `/admin`; keep tables/APIs): Pedidos, Stock, Merma, Ajustes de tienda, Catálogo tabs (`/admin/notificaciones` redirects to Email diario). **Purchase orders are disabled** (`POST /api/orders`, receive/reopen/cancel → `410`); tables kept. **Control de stock** shows, top to bottom, the Conteo sin enviar warning, three tinted figure cards, Estado de los productos (rows tinted by status), Pedidos por proveedor (the suggested order: name and "Último Hecho", the weekday rule `weekdayRuleLine` and the conditions `conditionsLine`, a grid table with a tinted Stock cell and Sugerido on grey; no Copiar tabla; after Hecho one line "Marcado hecho por … a las …" with Deshacer), the Calendario de pedidos and the Registro de conteos; **Tendencias** shows Uso (no section title; columns "Al día, últimos 7 días", "Al día, media 4 semanas", Comparación, Cambio) and Recepción (one row per supplier delivery, the last 7 days: Día, Productos que han subido via `risesText`, "de X a Y" or "+N" when the line is long, Proveedor, Estado "Pedido marcado", "Sin pedido marcado" or "No ha llegado" via `recepcionEstado`); both pages read one endpoint (`GET /api/panel`, `services/panel.js`, rules in `services/panelRules.js`, wording in `services/panelText.js`; the daily email reuses `buildSupplierOrders`). Per-supplier ordering settings (Días de reparto, Antelación, Hora límite, Cómo se pide, Pedido mínimo (€) in `min_order_eur` (migration 034), and Otras condiciones, the free-text `min_order`) are on `suppliers`. The euro minimum is the supplier's order condition, not a product price. The Calendario de pedidos has weekday columns (Lun to Dom, no dates) and a Reglas column per supplier (`reglasLine` in `panelText.js`: Cómo se pide and the minimum in euros, "WhatsApp, mínimo 150 €"; "Sin reglas" with neither; no Antelación, the grid shows it; on phone only under the "pedir antes de las" lines). "Hecho" rows (`supplier_orders_done`) store who, when and the expected delivery date, never quantities; Deshacer deletes the row until that date. **Excel export** (admins only): `POST /api/exports/counts.xlsx` and `GET /api/exports/preview`, built in `services/excelExport.js` (pure `buildExportWorkbook`, DB in `loadExportData`). Four sheets: Resumen, Conteos, Por producto (a column per day up to 31 days, per ISO week up to 6 months, per month beyond, with use from the Panel's rule), Incidencias. Historial has a "Descargar Excel" per sent count (same file for that day). **Recetas** removed from nav/routes (`/recetas*` → `/`); guides data kept. Daily email recipients = the list in Admin, Email diario (`app_settings.notify_emails`, at most 10); `users.receives_alerts` was dropped (migration 032). No Sunday full summary: the same daily email every day. No clock-in. **Two counts a day** (Admin, Conteos, `/admin/conteos`; `app_settings.dos_conteos_*`, `conteo_*_desde`, `obligatorios_mediodia`, migration 033; rules in `services/turnos.js`): on a selected weekday each count has `count_sessions.turno` 'mediodia' or 'noche' (NULL on one-count days), fixed at start, at most one sent per Madrid day and turn (unique index). Conteo shows a card per turn and starts nothing by itself. With "Solo en el conteo de noche" every product is optional at midday (`allOptional` on the open session). A midday count never emails (`email_due_at` NULL); only the night count stops the "no se ha enviado" email. Daily use is measured between each day's last count (`dayEndSeries`: the night count, or the only one); midday counts feed statuses, Recepción and the latest stock. Historial and the Excel Conteos sheet name the turn; Por producto takes the night count.

**Tests never use the shared app DB.** Backend Vitest and Playwright E2E use `DATABASE_URL_TEST` / `TEST_DATABASE_URL` (`solana_stock_test`). Playwright’s webServer forces that URL; the suite refuses a non-localhost API unless `E2E_ALLOW_REMOTE=1`. Cloudflare Pages preview talks to the Render staging API via the Pages Function (`API_ORIGIN`) — not the test DB. Soft-clean scratch rows with `node scripts/cleanup-test-data.mjs` (dry-run; `--apply` to write) — products, employees, their count sessions (cancel), and scratch users.

**Reserved E2E names:** when `NODE_ENV=production` or `DATABASE_URL` points at Render (`*.render.com` / `dpg-*`), creating/updating employees or products whose name starts with `E2E` returns `400 Nombre reservado para pruebas`. Local/CI test DBs remain allowed.

**Daily email:** settings in Admin, Email diario (`daily_email_enabled`, `daily_email_times` JSON keyed 1 to 7, `notify_emails`). When it is due: `backend/src/services/dailyEmailSchedule.js` (pure); content and rendering: `dailyEmail.js`; processing: `countEmails.js`. Every built email stores `email_log.snapshot` (Últimos envíos, Ver). `EMAIL_SENDING_ENABLED` defaults **false**: the cron still builds, stores and marks processed (`status` `skipped`), no provider call. `POST /api/internal/process-emails` auth = `CRON_SHARED_SECRET` (`X-Cron-Secret`), **not** `PROXY_SHARED_SECRET`; the Worker calls it every 5 minutes, all day. Pages Function returns 404 for `/api/internal/*`. **Do not deploy** `workers/email-cron/` yourself (README, "Activar el envío de emails"). `AUTH_TEST_MODE` stays on until production cutover.

## Stack

- **Backend**: Node (ESM) + Express + PostgreSQL + Argon2id sessions
- **Frontend**: Vite + React + TypeScript + Tailwind (SOLANA tokens)
- **Auth**: cookie session `solana.sid`, `rolling: true`. Tienda (`user`) **90 days**; admin login **14 days**. Modo encargado stores `elevatedAdminId`/`elevatedAt` on the same session (10 min idle; regenerates session id on elevate). Attribution uses `actorUserId(req)`. `requireAdmin` accepts role admin or elevation and re-checks the elevated admin is still active.

## Commands (from `solana-stock-pro/`)

```bash
npm run check          # typecheck + frontend build + backend syntax check
cd backend && npm run migrate && npm run bootstrap-admin && npm run seed && npm run dev
cd frontend && npm run dev    # Vite; proxies /api
cd frontend && npm run build
```

**The seed never runs automatically; live data is edited only in the app.** Render `startCommand` runs `migrate && bootstrap-admin && start` only. `npm run seed` is first-run-only (empty catalogue) or `npm run seed -- --force-insert-missing` (insert missing rows by `source_key` / name — never updates existing name, family, unit, minimum, `is_active`, supplier links or notes). `bootstrap-admin` creates the admin only if that email does not exist.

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
- **Compulsory days replace count frequency.** `products.compulsory_days` (ISO weekdays, 1 = lunes … 7 = domingo, Europe/Madrid; empty = always optional) decides which products must be saved before sending; every active product appears in every count and the rest are optional (unsaved optional products are absent, never zero). The compulsory set is computed for the **session's date** and snapshotted on send in `count_sessions.compulsory_product_ids`. **`products.count_frequency` / `count_weekday` are kept but unused** (no destructive migration); do not read or write them. Low stock (Panel, email) uses the latest registered value per product from any sent count. The status rule has one shared fixture, `shared/stock-status-cases.json`, run by both the backend and frontend unit tests.
- **No prices.** The app does not use prices: no price fields or columns on screens or in the Excel export, the API never returns or writes a supplier-link price, and the seed and scripts never write one. `product_suppliers.price` is kept but nullable (migration 026) and left NULL; the hidden legacy pages (Pedidos, Catálogo) are not reachable.
- **`products.target_stock` is unused.** Keep the column (no destructive migration). Do not expose it in UI, frontend APIs, email, or exports. Order shortfall and “Faltan para el mínimo” use `min_stock` only.
