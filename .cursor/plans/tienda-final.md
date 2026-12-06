# Plan: Solana Stock — tienda final

Status: **waiting for approval. No code until this plan is accepted.**

Replaces the earlier “restaurar pantallas” and “simplificar app tienda” briefs. The design rules and Definition of Done from the design-audit prompt remain mandatory and are folded into WP0 and section “Shared acceptance”. The older plan at `.cursor/plans/design-audit.md` is superseded by this file for structure and product work; its locked design choices that still apply are listed under WP0.

Base: `origin/main` at `b3b9960` (Tienda / Admin shell from PR 27). This plan moves the shop back to the three tabs in the new spec. Routes and backends for Stock, Merma, Planificar, Pedidos, Directorio, Catálogo and Usuarios stay; they leave the main navigation and reopen from Ajustes where the spec still needs them (Productos, Usuarios, Resumen de pedido, Notificaciones).

Read first: `solana-stock-pro/AGENTS.md`, `solana-stock-pro/docs/BRAND.md`, this file. Do not edit `docs/prototype/`.

One WP = one branch `cursor/<wp>-b749` = one PR, small commits. Spanish UI. Stock is never a stored column; movements are append-only; corrections are new movements.

## Open decisions (do not guess)

Reply to these before WP0 starts, or accept the recommended option.

1. **Máximo.** Products already have `target_stock`. Recommended: reuse it as “Máximo” in the UI and in emails. No new column.
2. **Unidad de conteo.** Products already have `unit_base_id` / abrev. Spec wants a suffix like “cajas”. Recommended: add `products.count_unit` (text). Empty falls back to the unit abrev. The ledger still uses `unit_base_id`.
3. **Cloudinary.** Not in the stock app today (URL field only). Not in the pre-approved deps. Recommended: add the `cloudinary` package and `CLOUDINARY_*` env vars, same pattern as solana-auth receipts. Alternative: keep URL paste until a later approval.
4. **Email scheduler.** Recommended: protected `POST /api/internal/process-emails` with `PROXY_SHARED_SECRET`, called every 5 minutes. Ship a Cloudflare Worker cron config in the repo and document that any external cron can hit the same endpoint.
5. **Lighthouse.** Section 11 asks for it; it is not in the pre-approved list (`exceljs`, `resend`, `@axe-core/playwright`). Recommended: add `lighthouse` as a root devDependency (same as the earlier audit answer). Say no if it should stay out.

## Locked design choices carried from the audit

- Self-host JetBrains Mono (woff2 under `frontend/public/fonts/`). Body text uses the system sans. Mono only for quantities, codes, and the logo. Remove the Google Fonts link.
- Card radius 11px, card padding 14px, input radius 7px stay. New gaps use a 4px scale.
- Tokens only. No hard-coded colours or sizes in pages. No `!important`. No inline sizing or typography styles.
- `--color-link` `#9A474C` for text links. Brand teja stays for fills. Oliva never alone for meaning.
- `--color-text-faint` on main (`#8C877E`) fails 4.5:1; WP0 darkens it to `#706C65` with a reason in the PR.
- `@axe-core/playwright` in WP0. `exceljs` and `resend` when WP4 / WP5 need them. `cloudinary` and `lighthouse` wait on the decisions above.

## What already exists on main (do not rebuild)

| Already there | Use as |
| --- | --- |
| `products.count_frequency` (`daily` \| `weekly`, default `daily`) via `013` | Keep. Add `count_weekday` for weekly. |
| `count_lines.reviewed`, `expected_qty` via `011` / `012` | Keep. “Filled” for send = a saved non-blank value (zero allowed). Review flag can stay as “confirmed on card” or fold into “has value”; the plan uses a saved line with a non-null quantity as the filled rule. |
| Close route allows role `user`; `allowPartial` is admin-only | Replace “close / Terminar” with “Revisar y enviar” + submit. Partial admin close of an unfinished day-scope is not in this spec; send stays disabled until every product in the day scope has a value. |
| `notify_emails` on `app_settings`, Resend via `fetch` in `notifications.js` | Extend: HTML+text, 15-minute due, summary weekdays, idempotent job. Prefer the pre-approved `resend` package when WP5 touches this file. |
| `img_url` on products | Keep. Upload path is WP2 once Cloudinary is approved. |
| `target_stock` | Treat as Máximo if decision 1 is accepted. |
| Guides tables and pages (routes currently redirect home) | WP6 remounts Recetas. Editing stays under Ajustes / admin. |
| Session cookie `maxAge` 7 days | WP1 lengthens the Tienda session and documents it. |

## Shared acceptance (every PR)

Paste real numbers in the PR description.

- `npm run check` and the contrast script pass.
- Screenshots at 375px, 768×1024, 1024×768, and 1280px.
- Playwright for the behaviours that PR owns.
- axe: 0 serious/critical on the screens that PR touches. Full set by the end: Conteo, Revisar y enviar, Historial, Recetas, Ajustes, Login.
- Lighthouse mobile accessibility ≥ 95 on Conteo and Recetas once those screens ship (if decision 5 says yes).
- Targets ≥ 44×44px; body ≥ 16px; nothing below 12px; no horizontal scroll at the four sizes.
- Grep of routed files: no `!important`, no inline sizing styles, no hard-coded hex in pages.

---

## WP0 — Foundations

Branch: `cursor/tienda-foundations-b749`

### Files

- `frontend/src/index.css` — tokens (type, space, radius, `--target-min: 44px`, `--color-link`, darker `--color-text-faint`), `@font-face`, `prefers-reduced-motion`. Raise `.badge` from 11px to the caption token. Remove existing `!important` rules by fixing the base.
- `frontend/tailwind.config.js` — body stack as `sans`, `mono` for quantities.
- `frontend/index.html` — drop Google Fonts.
- `frontend/public/fonts/` — JetBrains Mono 400/500/600/700 + OFL.
- `docs/BRAND.md` — body/mono split, link colour, faint text, three-tab shell (replaces the Tienda/Admin shell paragraph).
- `scripts/check-contrast.mjs` + root `package.json` `check`.
- Root devDependencies: `@axe-core/playwright`, and `lighthouse` if approved.

### Components (one file each, props in a top comment)

`Button`, `Field`, `NumberStepper`, `Card`, `Badge`, `Dialog`, `Toast`, `Skeleton`, `EmptyState`, `ErrorState`, `TabBar`.

`SolanaButton.tsx` re-exports `Button` so callers are not rewritten in this PR.

### Acceptance

Contrast script fails a bad fixture and passes the token pairs. `npm run check` green. Components export the states listed in the audit (primary/secondary/ghost/danger, field error, stepper unit, dialog, toast, skeleton, empty, error, tab current).

---

## WP1 — Navigation, roles, Modo encargado, responsive

Branch: `cursor/tienda-nav-b749`

### Structure

Tabs (always visible, ≥ 44px, icon + label ≥ 12px, no horizontal scroll, active = indicator + `aria-current="page"`):

| Tab | Route | Who |
| --- | --- | --- |
| Conteo | `/` | everyone |
| Historial | `/historial` | everyone |
| Recetas | `/recetas` | everyone |

Gear in the header → `/ajustes`, `aria-label="Ajustes"`, **admin only** (and elevated Modo encargado). Hidden for the plain Tienda account until elevation.

Stock, Merma, Planificar, Pedidos, Directorio, Catálogo, Usuarios leave the header and the admin list. Their routes and APIs stay. Ajustes becomes the only office entry and groups: Productos, Empleados, Usuarios, Notificaciones, Resumen de pedido, Exportar a Excel. (Productos and Empleados land in WP2; Resumen and Export in WP4/WP5.)

### Modo encargado

On the Tienda account, opening Ajustes shows “Modo encargado”: email + password for an admin. On success:

- Session keeps the Tienda `userId`.
- Server stores `elevatedAdminId` and `elevatedAt` on the same session.
- Authorization treats the request as admin while elevation is valid.
- After 10 minutes without a request that uses the elevated session, elevation is cleared and the UI returns to the Tienda session. The Tienda session itself does not end.

### Session length

- Tienda / role `user`: long-lived cookie (proposed **90 days**), `rolling: true`, documented in `README.md` and `AGENTS.md`.
- Admin laptop sessions can keep 7 days, or share 90 days; proposed: same cookie, elevation is what is short.
- Document: the tablet stays signed in as Tienda; do not sign out daily.

### Files

- `frontend/src/components/StoreLayout.tsx` — replace Tienda/Admin modes with `TabBar` + gear.
- `frontend/src/main.tsx` — remount `/historial`, `/recetas`, `/ajustes`; keep old `/admin/*` routes reachable but unlinked.
- `frontend/src/pages/AjustesHub.tsx` — Modo encargado gate + grouped links.
- `backend/src/app.js` — cookie `maxAge` / rolling.
- `backend/src/routes/auth.js` — `POST /auth/elevate`, `POST /auth/deelevate`, idle check in `requireAuth` / `requireAdmin`.
- `backend/src/middleware/roles.js` — admin via elevation.
- `README.md`, `AGENTS.md` — session and shell.
- Playwright: `tests/e2e/nav.spec.ts` — three tabs, no horizontal scroll at the four sizes, Escape closes menus, elevation + 10-minute idle (fake timers), shop user without elevation cannot open Ajustes content.

### Orientation

CSS and layout only in this PR: no fixed “phone-only” chrome. A rotation / scroll-position Playwright check that fills an input and rotates 768×1024 ↔ 1024×768 lands in WP3 once Conteo owns the drafts; this PR asserts no horizontal overflow at those sizes on Conteo (empty), Historial, Recetas (placeholder), Ajustes.

### Acceptance

Admin sees the gear. Tienda without elevation does not. Active tab is not colour alone. Long-lived session documented.

---

## WP2 — Data model + Ajustes → Productos + Empleados

Branch: `cursor/tienda-ajustes-data-b749`

### Migrations (next free number from main is `015`)

`015_tienda_count_fields.sql`

- `products.count_unit TEXT` (if decision 2 says yes).
- `products.count_weekday SMALLINT NULL CHECK (0–6)` — required when `count_frequency = 'weekly'`.
- `products.count_order INT NOT NULL DEFAULT 0`.
- Index on `(is_active, count_order)`.

`016_employees.sql`

- `employees (id UUID PK, name TEXT NOT NULL, is_active BOOLEAN NOT NULL DEFAULT TRUE, created_at, updated_at, created_by, updated_by)`.
- Unique lower(trim(name)) among active rows (or among all — proposed: unique among all so a deactivated name cannot be re-added as a duplicate; rename instead).

`017_count_submit.sql`

- `count_sessions`: `counted_by_employee_id` → employees, `submitted_at`, `email_due_at`, `email_sent_at`, `revision INT NOT NULL DEFAULT 0`.
- `count_corrections (id, session_id, product_id, old_qty, new_qty, employee_id, created_by, created_at)` — append-only.
- No change to `product_stock` / movements rules.

Photo upload (if Cloudinary approved): `POST /api/catalogue/products/photo` (multipart), returns URL; store in `img_url`. Env: `CLOUDINARY_CLOUD_NAME`, `CLOUDINARY_API_KEY`, `CLOUDINARY_API_SECRET`, folder e.g. `solana-stock/products`. Resize like solana-auth receipts.

### Endpoints

- Catalogue product PUT/PATCH: accept `countUnit`, `countWeekday`, `countOrder`, `minStock`, `targetStock` (Máximo), `countFrequency`, `imgUrl`, family, supplier + pack size (existing `product_suppliers`).
- `PUT /api/catalogue/products/order` — array of ids for walking order.
- `GET/POST/PATCH /api/employees` — list, add, rename, deactivate. PATCH cannot hard-delete. Deactivate rejected only when… never blocked; history keeps the id.
- Settings: no change yet beyond what Productos needs.

### UI

- `frontend/src/pages/ajustes/ProductosPage.tsx` (new) — list + edit: photo (file/`capture="environment"`), name, family/zone, count unit, min, max, frequency + weekday, walking order (drag + up/down buttons), supplier, pack size, active. “Sin foto” marker when `img_url` is empty.
- `frontend/src/pages/ajustes/EmpleadosPage.tsx` (new).
- Wire from `AjustesHub`. Existing `CatalogoPage` route stays for now, unlinked; Productos is the count-facing editor. Plan does not delete CatalogoPage until a later cleanup is approved.

### Tests

- Backend: weekly product without weekday → 400; reorder persists; employee deactivate keeps FK on old sessions.
- Playwright: admin elevates → Productos → set frequency weekly + weekday → save; Empleados add + rename.

### Acceptance

Walking order and frequency editable. No stock column introduced.

---

## WP3 — Conteo flow

Branch: `cursor/tienda-conteo-b749`

### Day scope

Active products where `count_frequency = 'daily'`, plus `weekly` products whose `count_weekday` is today’s weekday (Europe/Madrid). Sorted by `count_order`, grouped by family/zone.

### Product card

Photo large; tap → full-screen Dialog. No photo → family colour + initial; admin also sees “Sin foto”. Name. `NumberStepper` with unit suffix inside the field. Last count as caption. Targets ≥ 44px. `inputMode="decimal"`.

### Rules

- Every product in scope must have a saved value. Zero counts. Blank does not. Header sticky: “34 de 40”, `role="progressbar"` with values, button “Ir al siguiente pendiente”.
- “Revisar y enviar” disabled until all filled.
- Per-row state: guardando / guardado / error + “Reintentar”. Inline “Introduce un número positivo” on bad input; typed text stays.
- Offline: `localStorage` queue (try/catch), banner “Sin conexión: N cambios pendientes”, sync on `online`, once per product.
- No `window.confirm`.

### Review page (full page, not a popup)

Route proposed: `/conteo/revisar` (or in-page step). Required dropdown “¿Quién ha hecho el conteo?” from active employees. Enviar disabled until a name is selected. Summary: counted count, below minimum, unusual values (outside ⅓–3× of last count) marked “Revisa este valor”.

Enviar →:

1. Set `counted_by_employee_id`, `submitted_at`, bump `revision`, set `email_due_at = now() + 15 minutes`, clear need for a new send if resending (`email_sent_at` stays until the job sends the next one; see WP5).
2. Ledger: first submit of a session runs the same close path as today (snapshot `expected_qty`, append `conteo_ajuste` for non-zero diffs vs current stock, status `cerrado`). Resubmit after corrections only appends movements for correction deltas (new − old), never edits old movements.
3. Confirmation: “Conteo enviado por Laura a las 10:42. El resumen se enviará por email a las 10:57.” + “Corregir conteo”.

### Reopen / correct

- Same local day (Madrid): Tienda user or admin can reopen.
- After that day: admin only.
- Reopen sets session `abierto` again (single open rule: cancel or block if another open exists — proposed: reopen is only allowed when no other open session exists; normally the reopened one is the only candidate).
- Edits to a line after submit write `count_corrections` and, once re-sent, append a movement for (new − old).
- Re-send requires the employee name again and restarts `email_due_at`.

### Files

- `frontend/src/pages/stock/ConteoPage.tsx` — rewrite to the rules above.
- `frontend/src/lib/conteoOfflineQueue.ts` — localStorage queue.
- `backend/src/routes/stock.js` / `services/stock.js` — submit, reopen, correct; remove “Terminar / allowPartial” UX from the shop path (endpoint may remain unused).
- `tests/e2e/conteo.spec.ts` — core flow and offline flow from section 11.
- Rotation test: fill three drafts at 768×1024, resize to 1024×768, values and scroll position remain.

### Acceptance

Playwright core + offline green. Lighthouse on Conteo ≥ 95 if approved.

---

## WP4 — Historial + Excel export

Branch: `cursor/tienda-historial-b749`

### Historial UI

- List: date, who counted (employee name), product count, below-minimum count, “corregido” when `revision > 1` or corrections exist.
- Detail: per product counted value, difference vs previous count’s value (stock up as “+12 cajas”), correction trail.
- Admin: “Corregir” → same reopen path as WP3.

Files: `frontend/src/pages/stock/CountHistoryPage.tsx`, route `/historial`.

### Excel

Dependency: `exceljs` (pre-approved).

- `POST /api/exports/counts.xlsx` (admin) — body: `{ from, to }`.
- Sheets: **Conteos** (fecha, quién, producto, unidad, contado, anterior, diferencia, bajo mínimo), **Correcciones** (fecha, quién, producto, antes, después), **Productos** (current settings).
- Frozen header, column widths set, dates as real dates.

Files: `backend/src/routes/exports.js`, `backend/src/services/exportCounts.js`, Ajustes link “Exportar a Excel”.

### Tests

Playwright: open historial detail, see a correction after the WP3 flow. Backend or script check: workbook has three sheets and date cells.

### Acceptance

Export opens in Excel/LibreOffice with correct types. Historial shows the correction marker.

---

## WP5 — Email + scheduler + Resumen de pedido

Branch: `cursor/tienda-email-b749`

### When

15 minutes after submit or re-submit (`email_due_at`). Send if (a) at least one product below minimum on that count, or (b) today is a configured summary weekday. No count that day → no email that day; next email mentions “último conteo: fecha”.

Correction after an email already sent: new due 15 minutes later; subject titled “Corrección”.

### Content

HTML + plain text. Subject: `Solana · Conteo DD/MM · N productos bajo mínimo` (or `Resumen semanal` on summary day with none low). Table: Producto | Actual | Mínimo | Máximo | A pedir (máximo − actual, rounded up to pack size, never negative) | Proveedor. Below-minimum rows bold + “Bajo mínimo” in text. Sort: below minimum first, then supplier. Non-summary: only below-minimum rows. Summary day: all products. “Sigue bajo mínimo desde el D/M” when previous counts were already low.

### Delivery

- Do not use `setTimeout`.
- `POST /api/internal/process-emails` — header/secret `PROXY_SHARED_SECRET` (or `Authorization: Bearer …`). Idempotent: one send per due session where `email_due_at <= now()` and the send slot has not been consumed (`email_sent_at` for that revision — proposed: store `email_sent_revision` so a correction can send again).
- Job every 5 minutes (Worker cron + README for external cron).
- Provider: Resend (`RESEND_API_KEY`, `MAIL_FROM`). Log every attempt (success/fail) to stdout and a small `email_log` table (proposed in this migration).
- Settings: `summary_weekdays SMALLINT[]` on `app_settings`; recipients already `notify_emails`. Test email button in Ajustes → Notificaciones.

### Resumen de pedido

Ajustes page: current stock vs min/max and “A pedir”, grouped by supplier, “Copiar” per supplier (plain text). No in-app ordering. Uses ledger stock via the existing view.

### Files

- `backend/migrations/018_email_schedule.sql` — session email columns if not fully in 017, `app_settings.summary_weekdays`, `email_log`.
- `backend/src/services/countEmail.js`, extend or replace `notifications.js` count path.
- `backend/src/routes/internal.js` — process-emails.
- `workers/process-emails.js` (Cloudflare Worker) + README.
- `frontend/src/pages/ajustes/NotificacionesPage.tsx`, `ResumenPedidoPage.tsx`.
- Dependency: `resend` if we leave raw `fetch`.

### Tests

Playwright or backend tests with fake clock and mocked Resend: due 15 minutes after send; bold/below-minimum content; summary-day lists all; correction email; no duplicate sends for the same revision.

### Acceptance

Section 11 email bullets green. Render sleep does not block the cron path.

---

## WP6 — Recetas

Branch: `cursor/tienda-recetas-b749`

### UI

- List: card grid (cover, title, time), search, family filter. Shop sees published only.
- Detail: photo, ingredients, numbered steps, body ≥ 16px, measure ≤ 70ch, proportional font. 16:9 placeholder `role="img"` “Vídeo próximamente” when no video; `VideoEmbed` when linked.
- Optional local checkbox state per step in `localStorage`.
- Editing only via Ajustes/admin (remount admin guide editor under Ajustes → Recetas, or keep `/admin/guias` linked only from Ajustes).

### Files

- Remount `GuidesListPage` / `GuideDetailPage` in `main.tsx` for `/recetas` and `/recetas/:idOrSlug`.
- Adjust copy (“Recetas”). Apply Field/Button; remove `window.confirm` on the admin editor (Dialog) if that editor is linked again — those confirms are currently in an unrouted file; when remounted they must use Dialog.

### Acceptance

Lighthouse on Recetas ≥ 95 if approved. axe clean. Placeholder and VideoEmbed paths both covered.

---

## Out of scope

In-app ordering with suppliers. Push notifications. Brand restyle. Deleting Stock/Merma/Planificar/Pedidos/Directorio/Catálogo backends. Changing solana-auth. New deps beyond the approved list and the open decisions above.

## Dependency ask (summary)

| Package | When | Status |
| --- | --- | --- |
| `@axe-core/playwright` | WP0 | Pre-approved |
| `exceljs` | WP4 | Pre-approved |
| `resend` | WP5 | Pre-approved (fetch already works; package optional) |
| `lighthouse` | WP0 | Needs decision 5 |
| `cloudinary` | WP2 | Needs decision 3 |
