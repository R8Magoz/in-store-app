# Plan: Solana Stock — tienda final

Status: **approved 6 Dec 2026, 13:51 Europe/Amsterdam. WP0 in progress. One WP = one branch/PR; never commit product code to main.**

Replaces the earlier “restaurar pantallas” and “simplificar app tienda” briefs. The design rules and Definition of Done from the design-audit prompt remain mandatory. `.cursor/plans/design-audit.md` is history only.

Base: `origin/main` (includes `716d77f` plan commit on top of `b3b9960`). Spec to apply: the final shop document (Conteo | Historial | Recetas, Ajustes via Modo encargado). Tienda = shared tablet account (`user`). Admin = Sergio and Marc via Modo encargado (or a direct admin login on a laptop).

Read first: `solana-stock-pro/AGENTS.md`, `solana-stock-pro/docs/BRAND.md`, this file. Do not edit `docs/prototype/`.

One WP = one branch `cursor/<wp>-b749` = one PR, small commits. Spanish UI. Stock is never a stored column; movements are append-only; corrections are new movements.

## What changed in this revision

| Topic | Previous plan | Now |
| --- | --- | --- |
| Máximo | Label **Máximo** on `target_stock` | **Removed from product surface.** Keep `target_stock` column (unused). Hide in UI, frontend APIs, email, exports. Shortfall = mínimo − registrado. |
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

1. **Máximo / `target_stock`**: column kept, **unused**. Never show in UI, frontend APIs, email, or exports. Order / email shortfall uses **mínimo**.
2. **Unit** = `unit_base_id` / unit abrev. No `count_unit` column. Block unit edits when movements exist (see WP2).
3. **Cloudinary** = yes, as above. Photo MIME filter: JPEG/PNG/WebP/HEIC only.
4. **Cron** = yes, as above. You deploy the Worker.
5. **Lighthouse** = yes, WP0.
6. **Icons** = `lucide-react` (ISC). One stroke width and one size per context; 44px touch target around the gear.

## Locked design choices (audit)

- Self-host JetBrains Mono under `frontend/public/fonts/`. Body = system sans. Mono only for quantities, codes, logo. Remove Google Fonts link.
- Card radius 11 / pad 14 / input radius 7 stay. New gaps use a 4px scale.
- Tokens only. No hard-coded colours/sizes in pages. No `!important`. No inline sizing/typography.
- `--color-link` `#9A474C`. Brand teja for fills. Oliva never alone for meaning.
- `--color-text-faint` → `#706C65` (current `#8C877E` fails 4.5:1). Reason in the PR.
- Deps: `@axe-core/playwright` + `lighthouse` (WP0), `cloudinary` + `lucide-react` (WP2), `exceljs` (WP4), `resend` (WP5).

## What already exists (do not rebuild)

| Already there | Use as |
| --- | --- |
| `products.count_frequency` (`daily` \| `weekly`) via `013` | Keep. Add `count_weekday` only. |
| `count_lines.reviewed`, `expected_qty` via `011` / `012` | Keep. “Filled” = saved line with a quantity (zero allowed; blank is not). |
| Close allows role `user`; `allowPartial` admin-only | Shop path becomes “Revisar y enviar”. Send disabled until every product in **today’s scope** has a value. |
| Resend via `fetch` | Extend to HTML+text, 15-minute due, **Sunday (Europe/Madrid) full summary**, idempotent job. Recipients = active admins with `users.receives_alerts` (not `notify_emails`). Prefer `resend` package in WP5. |
| `img_url`, `unit_base_id`, `min_stock`, `target_stock` | Photo, unit, Mínimo. `target_stock` unused (kept in DB). |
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

Stock, Merma, Pedidos, Catálogo tabs, Notificaciones, and Ajustes de tienda leave the Ajustes nav (routes redirect to `/ajustes`; APIs/tables stay). Ajustes menu order: Productos, Empleados, Proveedores, Usuarios, Resumen de pedido, Exportar a Excel, Cerrar sesión de la tablet. Units/families + default min / store name live under Productos. Productos/Empleados in WP2; Resumen/Export/email in WP4–WP5.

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

- `products.count_weekday SMALLINT NULL CHECK (0–6)` — **required when** `count_frequency = 'weekly'`.
- `products.count_order INT NOT NULL DEFAULT 0`.
- Index `(is_active, count_order)`.
- **No** `count_unit` column.

`016_employees.sql`

- `employees (id, name, is_active, created_at, updated_at, created_by, updated_by)`.
- Unique `lower(trim(name))` on all rows (deactivate + rename; do not re-add a duplicate).

`017_count_submit.sql`

- `count_sessions`: `counted_by_employee_id`, `counted_by_name` (snapshot), `submitted_at`, `email_due_at`, `email_sent_at`, `email_sent_revision`, `revision INT NOT NULL DEFAULT 0`.
- `count_corrections` append-only: session, product, old_qty/`NUMERIC(12,3)`, new_qty/`NUMERIC(12,3)`, employee_id, `employee_name` (snapshot), created_by, created_at.
- FKs: session/product/employee → **ON DELETE RESTRICT**.
- Ledger unchanged: still append-only movements.

`018_wp2_review_fixes.sql` (post-merge hardening; do not edit 015/017)

- Backfill `count_order` by name order; backfill weekly `count_weekday` then `CHECK (count_frequency <> 'weekly' OR count_weekday IS NOT NULL)`.
- Add name snapshot columns; coerce qty to `NUMERIC(12,3)`; replace FKs with `ON DELETE RESTRICT`.

### Unit change — block + safe path

- When **`AUTH_TEST_MODE` is off**: if `unit_base_id` changes and the product has any `stock_movements`, return **400** with a plain Spanish message. UI disables the unit control and explains: “Esta unidad no se puede cambiar porque el producto ya tiene movimientos de stock.”
- When **`AUTH_TEST_MODE` is on**: allow the change. UI shows a warning: “Las cantidades anteriores quedarán en la unidad antigua.” So the catalogue can be fixed before launch.
- **Safe path in production (documented in Productos UI and README):** create a **new** product with the correct unit, set walking order / frequency / min / supplier, **deactivate** the old product. Old movements stay on the old product (append-only). Do not rewrite history. Do not offer a silent unit swap.

### Cloudinary

- Dependency: `cloudinary`.
- Env: `CLOUDINARY_URL` only (documented in README + `render.yaml` with `sync: false`).
- Folder: `solana-stock/` (e.g. `solana-stock/products`).
- `POST /api/products/photo` — multipart, server-side signed upload, store returned URL in `img_url`.
- **MIME filter**: only `image/jpeg`, `image/png`, `image/webp`, `image/heic`, `image/heif`. Error: “Solo se aceptan fotos (JPG, PNG, WebP o HEIC).”
- Delivery: transform max width **800px** (URL transform or upload preset). Same Cloudinary account as the expense app.

### Endpoints / UI

- Product PUT/PATCH: `unitBaseId`, `countWeekday`, `countOrder`, `minStock`, `countFrequency`, `imgUrl`, family, supplier + pack (`conversion_to_base`, `purchase_multiple`). **Do not accept or return `targetStock`.**
- `PUT /api/products/order` — walking order.
- `GET/POST/PATCH /api/employees` — add, rename, deactivate (never hard-delete).
- `frontend/src/pages/ajustes/ProductosPage.tsx` — photo (file / `capture="environment"`), name, family/zone, **unit** (from units list), min (no máximo), frequency + weekday, walking order (drag + up/down), supplier, pack size, active. “Sin foto” when empty.
- `frontend/src/pages/ajustes/EmpleadosPage.tsx`.
- Shell icons via `lucide-react` (List / Clock / BookOpen / Settings); gear has ≥44px touch target.
- Existing `CatalogoPage` stays unlinked until a later cleanup is approved (also hide máximo there).

### Tests

Weekly without weekday → 400. Unit change with movements → 400. Reorder persists. Employee deactivate keeps history FKs. Non-image photo → 400 with the Spanish MIME message. Playwright: elevate → Productos frequency/weekday; Empleados add/rename; photo upload mocked.

### Acceptance

No `count_unit` column. `target_stock` unused / not exposed. Cloudinary + MIME filter documented. Lucide icons in shell.

---

## WP3 — Conteo flow

Branch: `cursor/tienda-conteo-b749` → polish PRs `#34` / `#35` → close-out `cursor/tienda-conteo-closeout-b749`

**Status: ✅ complete** (core flow + polish + dnd-kit reorder + offline Playwright). Do not reopen WP3 scope except review fixes.

**Do not implement until WP2 review fixes are approved.**

### Day scope (no chips)

Active products due **today** (Europe/Madrid):

- `count_frequency = 'daily'`, or
- `count_frequency = 'weekly'` and `count_weekday = today`.

Sorted by `count_order`, grouped by family/zone. **No Hoy / Semana / Todo chips.**

### Product card

- Large photo; tap → full-screen Dialog. No photo → family colour + initial; admin also sees “Sin foto”.
- Name + **unit** abrev.
- `NumberStepper` that **starts empty** (never pre-fill last value). `inputMode="decimal"`. Targets ≥ 44px.
- Per-product **“Guardar”** button. **No auto-save.** A value is registered only when Guardar is pressed.
- Offline: Guardar queues the value; card shows **“Pendiente de enviar”**. Sync on `online`, once per product. Banner “Sin conexión: N cambios pendientes”.
- After successful Guardar, card shows **“Registrado: 4 cajas · Mínimo: 6”** and a horizontal bar:
  - Scale **0 → 2 × minimum** (capped). If minimum is **0**, show **no bar**, only the text.
  - Visible marker at the minimum labelled **“Mín.”**.
  - Fill colour **plus** text **“Bajo mínimo”** or **“OK”** (never colour alone).
- Row states: vacío / pendiente de enviar / guardado / error + “Reintentar”. Inline “Introduce un número positivo”; typed text stays.

### Rules

- Sticky header “34 de 40”, `role="progressbar"` with values, “Ir al siguiente pendiente”.
- **“Revisar y enviar” stays disabled until every product due today is saved** (Guardar pressed; zero is valid; blank is not).
- Leaving Conteo with values typed but not saved → `Dialog`: **“Tienes N productos sin guardar”** with **“Seguir contando”** / **“Salir sin guardar”**. No `window.confirm`.

### Review page (full page)

`/conteo/revisar`. Required “¿Quién ha hecho el conteo?” (active employees). Enviar disabled until a name is selected. Summary: counted, below minimum, unusual (outside ⅓–3× last count) with “Revisa este valor”.

Enviar → set employee + **name snapshot** (`counted_by_name`), `submitted_at`, bump `revision`, `email_due_at = now() + 15m`; first submit closes via ledger (`expected_qty` + `conteo_ajuste`); corrections later append delta movements only (with `employee_name` snapshot). Confirmation copy with email time + “Corregir conteo”. History always shows the snapshot name, never the live employee name.

### Reopen / correct

- Same Madrid day: Tienda or admin. Later days: admin only.
- Reopen → `abierto` only if no other open session.
- Corrections → `count_corrections` + movement on re-send for (new − old).
- Re-send requires the name again; restarts `email_due_at`.

### Files

`ConteoPage.tsx`, `conteoOfflineQueue.ts`, stock routes/services submit/reopen/correct, `tests/e2e/conteo.spec.ts` (core + offline + rotation 768↔1024).

### Playwright (required)

- Tap **+ ×5** and **− ×1**, then **Guardar**. Registered value is **4**; bar marker is at the minimum.
- Offline queue + leave-with-unsaved Dialog.

### Acceptance

Playwright core + offline green. Lighthouse Conteo ≥ 95.

---

## WP4 — Historial + Excel export

Branch: `cursor/tienda-historial-b749`

**Status: in review** (PR open; wait for approval before merge).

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

15 minutes after send/re-send; products below minimum (bold) with Registrado | Mínimo | Faltan | Proveedor. **On Sundays (Europe/Madrid)** the email lists **all** products. No count that day → no email; “último conteo: fecha” next time; Corrección subject after a post-send fix.

**Email columns:** Producto | Registrado | Mínimo | **Faltan para el mínimo** | Proveedor.

- **Faltan para el mínimo** = `mínimo − registrado`, rounded **up** to the supplier pack (`conversion_to_base` / `purchase_multiple`), **never negative**.
- Rows below the minimum in **bold** (+ text marker; never colour alone).
- No Máximo column.
- Recipients: active `admin` users with `receives_alerts = true` (Usuarios checkbox). No recipients settings page; no `summary_weekdays` setting.

### Delivery

- `POST /api/internal/process-emails` + `PROXY_SHARED_SECRET`. Idempotent via `email_sent_revision`.
- Worker: `solana-stock-pro/workers/email-cron/` + `wrangler.toml`. Cron every 5 minutes, **07:00–23:00 Europe/Madrid only**. On 5xx/timeout, retry once after 60 s.
- README: step-by-step Worker deploy (**you** run it). `RESEND_API_KEY`, `MAIL_FROM`, `PROXY_SHARED_SECRET` in Render (`sync: false` where secrets).
- `email_log` table + stdout.
- Resumen de pedido page: stock vs mínimo / Faltan para el mínimo by supplier, “Copiar”.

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
| `lucide-react` | WP2 | Approved (ISC) |
| `exceljs` | WP4 | Pre-approved |
| `resend` | WP5 | Pre-approved |
