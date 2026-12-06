# Plan: Solana Stock — tienda final

Status: **approved 6 Dec 2026, 13:51 Europe/Amsterdam. WP0 in progress. One WP = one branch/PR; never commit product code to main.**

Replaces the earlier “restaurar pantallas” and “simplificar app tienda” briefs. The design rules and Definition of Done from the design-audit prompt remain mandatory. `.cursor/plans/design-audit.md` is history only.

Base: `origin/main` (includes `716d77f` plan commit on top of `b3b9960`). Spec to apply: the final shop document (Conteo | Historial | Recetas, Ajustes via Modo encargado). Tienda = shared tablet account (`user`). Admin = Sergio and Marc via Modo encargado (or a direct admin login on a laptop).

Read first: `solana-stock-pro/AGENTS.md`, `solana-stock-pro/docs/BRAND.md`, this file. Do not edit `docs/prototype/`.

One WP = one branch `cursor/<wp>-b749` = one PR, small commits. Spanish UI. Stock is never a stored column; movements are append-only; corrections are new movements.

## What changed in this revision

| Topic | Previous plan | Now |
| --- | --- | --- |
| Máximo | Open | Reuse `target_stock`. Label **Máximo** in UI and email. |
| Counting unit | Proposed new `count_unit` text | **No new field.** `unit_base_id` is the counting unit (editable in Ajustes → Productos). Count, minimum, maximum and stock are all in that unit. “A pedir” uses `product_suppliers.conversion_to_base` / `purchase_multiple`. |
| Unit change with history | Not specified | **Block** changing `unit_base_id` when the product has any `stock_movements`. UI explains why. Safe path below. |
| Cloudinary | Open / separate keys | **Yes.** `cloudinary` package. Env: **`CLOUDINARY_URL`**. Folder `solana-stock/` in the same account as the expense app. Server-side signed upload. Images resized on delivery (max 800px). Document in README and `render.yaml` (`sync: false`). |
| Cron | Generic Worker mention | **Yes.** Worker in `solana-stock-pro/workers/email-cron/` with `wrangler.toml`. Cron every 5 minutes, **only 07:00–23:00 Europe/Madrid**. `POST /api/internal/process-emails` with `PROXY_SHARED_SECRET`. Idempotent. Worker retries once after 60 s on 5xx/timeout. **You deploy the Worker; the agent does not.** Step-by-step deploy in README. |
| Lighthouse | Open | **Yes.** Root `devDependency` with `@axe-core/playwright` in WP0. |
| Frequency chips | Hoy / Semana / Todo | **Removed.** Day scope = daily products + weekly products whose `count_weekday` is today. Keep `count_frequency` from `013`. Add `count_weekday` (0–6, required when weekly). No `siempre`. |
| Recetas | Remount in WP6 | Still one of the **three main tabs**. Exact PR note below. |
| Shell | “Replace Tienda/Admin with tabs” | **Tabs for the shop floor** (Conteo, Historial, Recetas). Ajustes / Modo encargado is how Admin work happens. Tienda account stays signed in on the tablet. |

## What PR 26 / PR 27 did to Recetas

- **PR 26** (`e4dfba0`, merged as #26 “stock-sin-recetas”): **UI and routes only.** Removed Recetas from the shell. `/recetas`, `/recetas/:id`, `/admin/guias`, `/tienda/guias` became redirects to `/`. Did **not** drop `006_guides.sql`, `routes/guides.js`, `pages/guides/*`, seed content, or guide rows in the database.
- **PR 27** (`b3b9960`): restored the **Tienda / Admin header**. Did not delete recipes either; recipe URLs stayed as redirects.

WP6 remounts the existing guide pages on `/recetas` and restores the tab. Editing stays under Ajustes (admin / Modo encargado). Backend and data are already there.

## Decisions locked

1. **Máximo** = `target_stock`. Label “Máximo” everywhere (UI + email).
2. **Unit** = `unit_base_id` / unit abrev. No `count_unit` column. Block unit edits when movements exist (see WP2).
3. **Cloudinary** = yes, as above.
4. **Cron** = yes, as above. You deploy the Worker.
5. **Lighthouse** = yes, WP0.

## Locked design choices (audit)

- Self-host JetBrains Mono under `frontend/public/fonts/`. Body = system sans. Mono only for quantities, codes, logo. Remove Google Fonts link.
- Card radius 11 / pad 14 / input radius 7 stay. New gaps use a 4px scale.
- Tokens only. No hard-coded colours/sizes in pages. No `!important`. No inline sizing/typography.
- `--color-link` `#9A474C`. Brand teja for fills. Oliva never alone for meaning.
- `--color-text-faint` → `#706C65` (current `#8C877E` fails 4.5:1). Reason in the PR.
- Deps: `@axe-core/playwright` + `lighthouse` (WP0), `cloudinary` (WP2), `exceljs` (WP4), `resend` (WP5).

## What already exists (do not rebuild)

| Already there | Use as |
| --- | --- |
| `products.count_frequency` (`daily` \| `weekly`) via `013` | Keep. Add `count_weekday` only. |
| `count_lines.reviewed`, `expected_qty` via `011` / `012` | Keep. “Filled” = saved line with a quantity (zero allowed; blank is not). |
| Close allows role `user`; `allowPartial` admin-only | Shop path becomes “Revisar y enviar”. Send disabled until every product in **today’s scope** has a value. |
| `notify_emails`, Resend via `fetch` | Extend to HTML+text, 15-minute due, summary weekdays, idempotent job. Prefer `resend` package in WP5. |
| `img_url`, `unit_base_id`, `min_stock`, `target_stock` | Photo, unit, Mínimo, Máximo. |
| Guides tables, API, page files | WP6 remounts. |
| Session cookie 7 days | WP1 lengthens Tienda session. |

## Shared acceptance (every PR)

Paste real numbers in the PR description.

- `npm run check` and contrast script pass.
- Screenshots at 375px, 768×1024, 1024×768, 1280px.
- Playwright for that PR’s behaviours.
- axe: 0 serious/critical on screens touched. Full set by the end: Conteo, Revisar y enviar, Historial, Recetas, Ajustes, Login.
- Lighthouse mobile accessibility ≥ 95 on Conteo and Recetas when those ship.
- Targets ≥ 44×44px; body ≥ 16px; nothing below 12px; no horizontal scroll at the four sizes.
- Grep of routed files: no `!important`, no inline sizing, no hard-coded hex in pages.

---

## WP0 — Foundations

Branch: `cursor/tienda-foundations-b749`

### Files

- `frontend/src/index.css` — tokens, `@font-face`, reduced motion; raise `.badge` to caption (12px); remove `!important` by fixing the base.
- `frontend/tailwind.config.js` — `sans` = body stack, `mono` for quantities.
- `frontend/index.html` — drop Google Fonts.
- `frontend/public/fonts/` — JetBrains Mono 400/500/600/700 + OFL.
- `docs/BRAND.md` — body/mono, link, faint; shell = three tabs + Ajustes.
- `scripts/check-contrast.mjs` + root `check`.
- Root `devDependencies`: `@axe-core/playwright`, `lighthouse`.

### Components (one file each, props in a top comment)

`Button`, `Field`, `NumberStepper`, `Card`, `Badge`, `Dialog`, `Toast`, `Skeleton`, `EmptyState`, `ErrorState`, `TabBar`.

`SolanaButton.tsx` re-exports `Button`.

### Acceptance

Contrast script fails a bad fixture and passes token pairs. `npm run check` green. Components export the listed states.

### Follow-ups when rebuilding each page (do not do in WP0)

Apply in the WP that rebuilds the page (WP2 Productos/Empleados, WP3 Conteo, WP4 Historial, WP6 Recetas, etc.):

- Remove the remaining `!important` overrides (`StoreLayout`, `AjustesHub`, `UserLayout`, `AdminLayout`, `DirectorioPage`, `PlanificarPage`). No button below 14px.
- `NumberStepper`: built-in stepping with optional `step` (default 1) and `min` (default 0). `onStep` is no longer required. Fix the doc comment.
- `Toast` with tone `error`: `role="alert"`.

---

## WP1 — Navigation, roles, Modo encargado, responsive

Branch: `cursor/tienda-nav-b749`

### Structure

Shop floor tabs (always visible, ≥ 44px, icon + label ≥ 12px, no horizontal scroll, active = indicator + `aria-current="page"`):

| Tab | Route | Who |
| --- | --- | --- |
| Conteo | `/` | Tienda + elevated/admin |
| Historial | `/historial` | Tienda + elevated/admin |
| Recetas | `/recetas` | Tienda + elevated/admin (published only for Tienda) |

Header gear → `/ajustes`, `aria-label="Ajustes"`. Visible to admin accounts and to Tienda only after Modo encargado (or show the gear and gate the page — proposed: gear always visible on tablet so staff can open it, page asks for encargado credentials).

Stock, Merma, Planificar, Pedidos, Directorio, Catálogo, Usuarios leave the main nav. Routes and APIs stay. Ajustes groups: Productos, Empleados, Usuarios, Notificaciones, Resumen de pedido, Exportar a Excel, Recetas (edit). Productos/Empleados in WP2; Resumen/Export/email in WP4–WP5; Recetas edit link in WP6.

### Modo encargado

On the Tienda account, Ajustes asks for an admin email + password.

- Session keeps the Tienda `userId`.
- Server stores `elevatedAdminId` + `elevatedAt` on the same session.
- Auth treats the request as admin while elevation is valid.
- After **10 minutes** without an elevated request, elevation clears; UI returns to Tienda. The Tienda session does not end.

### Session length

- Role `user` (Tienda): cookie **90 days**, `rolling: true`, documented in `README.md` and `AGENTS.md`.
- Elevation is what is short (10 minutes idle).
- Tablet stays signed in as Tienda; do not sign out daily.

### Files

- `frontend/src/components/StoreLayout.tsx` — `TabBar` + gear (stop using Tienda/Admin as the primary chrome).
- `frontend/src/main.tsx` — mount `/historial`, `/recetas` (placeholder ok until WP6 if needed; preferred: mount list even if empty), `/ajustes`.
- `frontend/src/pages/AjustesHub.tsx` — Modo encargado + grouped links.
- `backend/src/app.js`, `routes/auth.js`, `middleware/roles.js` — cookie + elevate/deelevate.
- `README.md`, `AGENTS.md`.
- `tests/e2e/nav.spec.ts` — tabs, sizes, Escape, elevation idle, Tienda without elevation cannot use admin Ajustes actions.

### Acceptance

Three tabs. Gear + Modo encargado. Long-lived Tienda session documented. No horizontal overflow at the four sizes.

---

## WP2 — Data model + Ajustes → Productos + Empleados

Branch: `cursor/tienda-ajustes-data-b749`

### Migrations (next free on main: `015`)

`015_count_weekday_and_order.sql`

- `products.count_weekday SMALLINT NULL CHECK (0–6)` — **required when** `count_frequency = 'weekly'` (enforce in API + a CHECK or trigger; app validates).
- `products.count_order INT NOT NULL DEFAULT 0`.
- Index `(is_active, count_order)`.
- **No** `count_unit` column.

`016_employees.sql`

- `employees (id, name, is_active, created_at, updated_at, created_by, updated_by)`.
- Unique `lower(trim(name))` on all rows (deactivate + rename; do not re-add a duplicate).

`017_count_submit.sql`

- `count_sessions`: `counted_by_employee_id`, `submitted_at`, `email_due_at`, `email_sent_at`, `email_sent_revision`, `revision INT NOT NULL DEFAULT 0`.
- `count_corrections` append-only: session, product, old_qty, new_qty, employee_id, created_by, created_at.
- Ledger unchanged: still append-only movements.

### Unit change — block + safe path

- When **`AUTH_TEST_MODE` is off**: if `unit_base_id` changes and the product has any `stock_movements`, return **400** with a plain Spanish message. UI disables the unit control and explains: “Esta unidad no se puede cambiar porque el producto ya tiene movimientos de stock.”
- When **`AUTH_TEST_MODE` is on**: allow the change. UI shows a warning: “Las cantidades anteriores quedarán en la unidad antigua.” So the catalogue can be fixed before launch.
- **Safe path in production (documented in Productos UI and README):** create a **new** product with the correct unit, set walking order / frequency / min / max / supplier, **deactivate** the old product. Old movements stay on the old product (append-only). Do not rewrite history. Do not offer a silent unit swap.

### Cloudinary

- Dependency: `cloudinary`.
- Env: `CLOUDINARY_URL` only (documented in README + `render.yaml` with `sync: false`).
- Folder: `solana-stock/` (e.g. `solana-stock/products`).
- `POST /api/catalogue/products/photo` — multipart, server-side signed upload, store returned URL in `img_url`.
- Delivery: transform max width **800px** (URL transform or upload preset). Same Cloudinary account as the expense app.

### Endpoints / UI

- Product PUT/PATCH: `unitBaseId`, `countWeekday`, `countOrder`, `minStock`, `targetStock` (Máximo), `countFrequency`, `imgUrl`, family, supplier + pack (`conversion_to_base`, `purchase_multiple`).
- `PUT /api/catalogue/products/order` — walking order.
- `GET/POST/PATCH /api/employees` — add, rename, deactivate (never hard-delete).
- `frontend/src/pages/ajustes/ProductosPage.tsx` — photo (file / `capture="environment"`), name, family/zone, **unit** (from units list), min, máximo, frequency + weekday, walking order (drag + up/down), supplier, pack size, active. “Sin foto” when empty.
- `frontend/src/pages/ajustes/EmpleadosPage.tsx`.
- Existing `CatalogoPage` stays unlinked until a later cleanup is approved.

### Tests

Weekly without weekday → 400. Unit change with movements → 400. Reorder persists. Employee deactivate keeps history FKs. Playwright: elevate → Productos frequency/weekday; Empleados add/rename; photo upload mocked.

### Acceptance

No `count_unit` column. Máximo label on `target_stock`. Cloudinary documented.

---

## WP3 — Conteo flow

Branch: `cursor/tienda-conteo-b749`

### Day scope (no chips)

Active products due **today** (Europe/Madrid):

- `count_frequency = 'daily'`, or
- `count_frequency = 'weekly'` and `count_weekday = today`.

Sorted by `count_order`, grouped by family/zone. **No Hoy / Semana / Todo chips.**

### Product card

Large photo; tap → full-screen Dialog. No photo → family colour + initial; admin also sees “Sin foto”. Name. `NumberStepper` with **unit abrev as suffix inside the field**. Last count as caption. Targets ≥ 44px. `inputMode="decimal"`.

### Rules

- Every product in today’s scope must have a saved value. Zero counts; blank does not.
- Sticky header “34 de 40”, `role="progressbar"` with values, “Ir al siguiente pendiente”.
- “Revisar y enviar” disabled until all filled.
- Row state: guardando / guardado / error + “Reintentar”. Inline “Introduce un número positivo”; typed text stays.
- Offline: `localStorage` queue (try/catch), banner “Sin conexión: N cambios pendientes”, sync on `online`, once per product.
- No `window.confirm`.

### Review page (full page)

`/conteo/revisar`. Required “¿Quién ha hecho el conteo?” (active employees). Enviar disabled until a name is selected. Summary: counted, below minimum, unusual (outside ⅓–3× last count) with “Revisa este valor”.

Enviar → set employee, `submitted_at`, bump `revision`, `email_due_at = now() + 15m`; first submit closes via ledger (`expected_qty` + `conteo_ajuste`); corrections later append delta movements only. Confirmation copy with email time + “Corregir conteo”.

### Reopen / correct

- Same Madrid day: Tienda or admin. Later days: admin only.
- Reopen → `abierto` only if no other open session.
- Corrections → `count_corrections` + movement on re-send for (new − old).
- Re-send requires the name again; restarts `email_due_at`.

### Files

`ConteoPage.tsx`, `conteoOfflineQueue.ts`, stock routes/services submit/reopen/correct, `tests/e2e/conteo.spec.ts` (core + offline + rotation 768↔1024).

### Acceptance

Playwright core + offline green. Lighthouse Conteo ≥ 95.

---

## WP4 — Historial + Excel export

Branch: `cursor/tienda-historial-b749`

- List: date, who, product count, below-minimum count, “corregido” when corrections / `revision > 1`.
- Detail: counted, difference vs previous count (“+12 cajas”), correction trail. Admin “Corregir”.
- `exceljs`: `POST /api/exports/counts.xlsx` with sheets Conteos, Correcciones, Productos. Frozen header, widths, real dates.
- Files: `CountHistoryPage.tsx`, export route/service, Ajustes link.

### Acceptance

Export opens with three sheets. Historial shows corrections.

---

## WP5 — Email + scheduler + Resumen de pedido

Branch: `cursor/tienda-email-b749`

### When / content

Unchanged from the spec: 15 minutes after send/re-send; (a) any below minimum or (b) summary weekday; no count that day → no email; “último conteo: fecha” next time; Corrección subject after a post-send fix. Table columns Producto | Actual | Mínimo | **Máximo** | A pedir | Proveedor. A pedir = max(0, ceil_to_pack(Máximo − Actual)) using `conversion_to_base` / `purchase_multiple`. Below-minimum bold + text marker.

### Delivery

- `POST /api/internal/process-emails` + `PROXY_SHARED_SECRET`. Idempotent via `email_sent_revision`.
- Worker: `solana-stock-pro/workers/email-cron/` + `wrangler.toml`. Cron every 5 minutes, **07:00–23:00 Europe/Madrid only**. On 5xx/timeout, retry once after 60 s.
- README: step-by-step Worker deploy (**you** run it). `RESEND_API_KEY`, `MAIL_FROM`, `PROXY_SHARED_SECRET` in Render (`sync: false` where secrets).
- `email_log` table + stdout. Settings: `summary_weekdays`, existing `notify_emails`, test email button.
- Resumen de pedido page: stock vs min/máximo / A pedir by supplier, “Copiar”.

### Acceptance

Fake-clock email tests green. Cold-start retry documented.

---

## WP6 — Recetas

Branch: `cursor/tienda-recetas-b749`

Restore the third tab using existing guides backend/tables/pages.

- Remount `GuidesListPage` / `GuideDetailPage` on `/recetas` and `/recetas/:idOrSlug` (stop redirecting).
- Card grid, search, family filter; shop = published only.
- Detail: photo, ingredients, numbered steps ≥ 16px / ≤ 70ch, 16:9 “Vídeo próximamente” or `VideoEmbed`.
- Optional step checkboxes in `localStorage`.
- Admin edit: link from Ajustes → Recetas to the existing editor; replace `window.confirm` with `Dialog`.

### Acceptance

Lighthouse Recetas ≥ 95. axe clean. Tab visible next to Conteo and Historial.

---

## Out of scope

In-app ordering with suppliers. Push notifications. Brand restyle. Deleting Stock/Merma/Planificar/Pedidos/Directorio/Catálogo backends. Agent deploying the Cloudflare Worker. Changing solana-auth.

## Dependencies

| Package | When | Status |
| --- | --- | --- |
| `@axe-core/playwright` | WP0 | Approved |
| `lighthouse` | WP0 | Approved |
| `cloudinary` | WP2 | Approved |
| `exceljs` | WP4 | Pre-approved |
| `resend` | WP5 | Pre-approved |
