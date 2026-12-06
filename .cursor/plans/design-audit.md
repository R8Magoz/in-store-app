# Plan: design-audit fixes

Status: **superseded by `.cursor/plans/tienda-final.md` (6 Dec 2026).** Keep only as history of the audit-era decisions. Do not implement from this file.

The previous draft described the shop before PR 27. A later revision followed PR 27’s Tienda/Admin shell. The final functional spec restores three tabs and is planned in `tienda-final.md`.

## What changed from the previous draft

- Work starts from `origin/main` at `b3b9960` (merge of PR 27), not from the menu-v4 checkout.
- Do not add `011_count_frequency.sql`. Migrations `011_count_line_reviewed.sql` and `012_count_line_expected.sql` already exist. `013_product_count_frequency.sql` already adds `products.count_frequency` with values `daily` and `weekly`, default `daily`. There is no `siempre` value and this plan does not add one.
- The shop is Tienda and Admin (`StoreLayout`). Recipes are not in the shop: `/recetas`, `/admin/guias`, and the tienda guide routes redirect to `/`. The three-tab shell is not built. `AppShell.tsx` is already gone. `UserLayout.tsx`, `AdminLayout.tsx`, `TiendaPortalPage.tsx`, and `pages/guides/*` are not mounted.
- WP5 (recipe reading view) is dropped. Lighthouse is on Conteo and Historial, not Recetas.
- User close of a complete count is already allowed. `POST /counts/sessions/:id/close` is `requireAuth`. `allowPartial` is rejected for anyone who is not admin. WP2 does not change that authorization and does not add a migration.
- Hoy / Semana / Todo already exist on Conteo. Hoy is `daily`, Semana is `weekly`, Todo is the chip `all` (both frequencies). The manager already sets Cada día / Cada semana on the product in Catálogo.

Locked decisions, unchanged:

1. Self-host JetBrains Mono. Body text uses the system sans. Mono only for quantities, codes, and the logo. Delete the Google Fonts link.
2. Keep card radius 11px, card padding 14px, input radius 7px. New gaps use the 4px scale.
3. Review shows a line when the difference is not zero, or when the counted quantity is below that product’s minimum.
4. Add `@axe-core/playwright` and `lighthouse` as root devDependencies in WP0.

Source of truth:

- `solana-stock-pro/AGENTS.md` — stock comes from the movements ledger.
- `solana-stock-pro/docs/BRAND.md` on main — palette, the Tienda/Admin shell, “there is no clock-in and no recipes.” This audit does not restyle the brand. The type section of BRAND.md still says JetBrains Mono for all UI text; WP0 updates that sentence to the locked pairing.
- The 3-tab brief is not the structure of this shop. Where that brief and the current shell disagree, the current shell wins. The audit still wins on type, contrast, targets, labels, and component behaviour.

One work package is one branch `cursor/<name>-b749` from this main, and one PR. No new pages. No folder moves. Unrouted files (`UserLayout`, `AdminLayout`, `TiendaPortalPage`, `pages/guides/*`) are not edited.

## Tokens (WP0, not applied yet)

| Token | Value | Why |
| --- | --- | --- |
| `--font-body` | `ui-sans-serif, system-ui, -apple-system, "Segoe UI", Roboto, "Helvetica Neue", Arial, sans-serif` | Proportional reading text. No CDN. |
| `--font-mono` | `'JetBrains Mono', ui-monospace, monospace` | Quantities, codes, logo. Self-hosted woff2, weights 400, 500, 600, 700, under `frontend/public/fonts/`, with the SIL license file. |
| `--text-body` | 16px | Minimum reading size. |
| `--text-secondary` | 14px | Supporting text. |
| `--text-caption` | 12px | Non-essential metadata only. Nothing below 12px. |
| `--space-1` … `--space-8` | 4, 8, 12, 16, 20, 24, 32, 40px | New gaps only. |
| `--radius-control` | 7px | Existing input/button radius. |
| `--radius-card` | 11px | Existing card radius. |
| `--radius-dialog` | 12px | Existing modal radius. |
| `--elevation-card` | existing `shadow-card` | No new shadow. |
| `--target-min` | 44px | Touch target. |
| `--color-link` | `#9A474C` | Teja darkened 18%. 6.21:1 on white, 5.54:1 on harina. Text links only. Fills stay `#BC575D`. |
| `--color-text-faint` | `#706C65` | Current `#8C877E` is 3.57:1 on white and 3.18:1 on harina. This darker step of the same hue is 5.22:1 on white and 4.66:1 on harina. Reason goes in the PR. |
| `--color-oliva` | unchanged `#A6B57E` | Never the only carrier of meaning. |

`scripts/check-contrast.mjs` checks the token pairs used for text and exits non-zero under 4.5:1 for text, or under 3:1 for large text and UI graphics. `npm run check` calls it. Pairs: teja on harina (must not be used as text; measured 4.02:1), link on harina, link on white, ink `#1F1F1F` on harina, muted `#5C5A55` on harina, faint on white, oliva on white (must fail if used as text), azulejo on white (4.39:1 — if a page uses it as text, switch that text to ink or link). Brand fills stay as they are.

## Shared acceptance (every PR)

Filled in the PR description with command output:

- `npm run check` passes, including the contrast script.
- axe reports 0 serious or critical on the screens that PR touches. The set for this shop is Conteo (`/`), Historial (`/admin/log-conteos`), Ajustes (`/ajustes`), and Login. There is no Recetas screen.
- Lighthouse mobile accessibility ≥ 95 on Conteo and Historial, in the PR that finishes each screen.
- Playwright asserts every interactive box is at least 44×44 CSS pixels at 375px width.
- Body text ≥ 16px, nothing below 12px, no horizontal scroll at 375px.
- Screenshots before and after at 375px and 1280px.
- Grep in the PR, limited to files imported from `main.tsx`: no `!important`, no inline `fontSize` / width / height, no hex colours in page files.

---

## WP0 — Design foundations

Branch: `cursor/design-foundations-b749`

### Files

- `frontend/src/index.css` — tokens, type, focus ring, reduced motion. `.badge` is 11px today; raise it to the caption token. Remove the `!important` on `.row-hover:hover` and on the danger input border by fixing the base rule.
- `frontend/tailwind.config.js` — `fontFamily.sans` becomes the body stack; add `fontFamily.mono`.
- `frontend/index.html` — remove the Google Fonts preconnect and stylesheet. `@font-face` lives in `index.css`.
- `frontend/public/fonts/` — the four woff2 files and the license.
- `docs/BRAND.md` — `--color-link`, the type scale, faint text, and the body/mono split. The shell section stays Tienda and Admin.
- `scripts/check-contrast.mjs` and the root `check` script.
- Root `package.json` — devDependencies `@axe-core/playwright` and `lighthouse`.

### Components

One file each, props in a comment at the top. No TabBar: the shell is two modes, not three tabs.

- `frontend/src/components/Button.tsx` — primary, secondary, ghost, danger; loading; disabled. Minimum height is `--target-min`. `SolanaButton.tsx` re-exports it so this PR does not rewrite every caller.
- `frontend/src/components/Field.tsx` — visible label, input or select, hint, error, unit suffix.
- `frontend/src/components/NumberStepper.tsx` — minus, input, plus, unit inside the field.
- `frontend/src/components/Card.tsx`
- `frontend/src/components/Badge.tsx`
- `frontend/src/components/Dialog.tsx` — focus trap, Escape, focus returns to the trigger. Not wired to the confirms yet (WP3).
- `frontend/src/components/Toast.tsx` — polite live region.
- `frontend/src/components/Skeleton.tsx`
- `frontend/src/components/EmptyState.tsx`
- `frontend/src/components/ErrorState.tsx` — message plus “Reintentar”.

### Override removed in this PR

`frontend/src/pages/stock/MermaPage.tsx` still has `inp !text-[16px] min-h-[48px]` and `style={{ fontSize: '16px' }}`. Replace that input with Field. Conteo’s `!min-h-12` buttons and the progress bar’s inline width stay until WP2, which is the PR that rebuilds that screen on Button and the progress element.

### Acceptance

- Contrast script fails a fixture pair below 4.5:1 and passes the token pairs above.
- `npm run check` green.
- Each new component file exports the states listed.
- Grep of `MermaPage.tsx` shows no `!text-`, `!min-h-`, or `fontSize`.

---

## WP1 — Shell on the current shop

Branch: `cursor/nav-shell-b749` after WP0 is on main.

Do not replace Tienda / Admin with Conteo / Historial / Recetas. Do not add a bottom tab bar.

`frontend/src/components/StoreLayout.tsx` is the shell.

- The header person control goes to `/ajustes` and is named `aria-label="Cuenta"`. Rename that accessible name to `Ajustes`. It stays one control. Salir stays in the header.
- Tienda and Admin already use a teja fill when active, and `NavLink` already sets `aria-current="page"`. Add a non-colour indicator (a border using the existing border token) so the active mode is not colour alone. Each control stays at least 44px, with icon and label.
- The phone admin list (`aria-label="Elegir sección"`) does not close on Escape and does not return focus. Escape closes it and focus returns to that button. The list is 9 items (Inicio, Planificar pedido, Catálogo, Directorio, Stock, Log de conteos, Log de pedidos, Usuarios, Ajustes). Leave the items. Do not invent groups. Ajustes itself already groups the office links in `AjustesHub.tsx`; do not rebuild that list.
- Rename the visible label “Log de conteos” to “Historial” in the admin list and on `CountHistoryPage.tsx` (`h1` is “Log de conteos” today). The route stays `/admin/log-conteos`.
- `AdminHome.tsx` still says “Control de stock de la tienda.” Replace that sentence with a plain line that does not use the old tagline, and replace the `text-[10px]` label on the stock cards with the caption token. “Portal tienda” and “Recetas y guías” survive only in unrouted files; those files stay untouched.

### Acceptance

- Playwright at 375px: Tienda and Admin are visible for an admin, the active one has `aria-current="page"` and the indicator, the header control’s accessible name is “Ajustes”, Escape returns focus to “Elegir sección”.
- A shop user does not see the Admin control.
- Grep of files imported from `main.tsx` has no “Portal tienda”, “Recetas y guías”, or “Control de stock”.

---

## WP2 — Conteo flow

Branch: `cursor/conteo-flow-b749`

Already on main, and left as it is:

- Chips Hoy (`daily`), Semana (`weekly`), Todo (`all`). Todo shows both frequencies. It is not a stored value.
- Catálogo already saves `countFrequency` as Cada día / Cada semana.
- A user can close when every product in the chip has a reviewed line. An admin can close a partial. The single open session and the ledger write in `closeCountSession` stay.
- Product rows are already cards with a photo or a family swatch, a stepper, and the last count as caption.

Still to do, in `frontend/src/pages/stock/ConteoPage.tsx` unless noted:

- Put the unit in the NumberStepper suffix. Today the unit is only in the caption under the name (`unitAbrev · Último conteo`).
- A non-numeric or negative value shows “Introduce un número positivo” on that row. The typed text stays. Today `onBlur` sets a page-level “La cantidad contada no es válida” and does not save, which is the right idea with the wrong place and the wrong sentence.
- Row state on the card: idle, “Guardando”, “Guardado” with an icon and that text, error with “Reintentar”. Today a saved row only says “Contado”, and a failed save is a page-level message.
- Offline: `localStorage` queue inside try/catch. Banner “Sin conexión: N cambios pendientes”. Flush on `online`, once per line. A typed value stays on screen if the write fails.
- The progress block becomes a sticky header. The bar is `role="progressbar"` with `aria-valuenow`, `aria-valuemin`, and `aria-valuemax`. Remove the inline `style={{ width }}`. The text stays “N de M contados”.
- Review cards keep the labels “Esperado”, “Contado”, and “Diferencia” as separate words. Change `notable()` so a line is included when the difference is not zero, or when the counted quantity is below `minStock`. The current rule (20% away from expected, or under minimum) is replaced by that locked rule. No new column. `expected_qty` is already snapshotted at close by migration 012.
- Admin partial close asks in a Dialog: “Cerrar conteo incompleto” and “Seguir contando”. Today it is an inline card, “Cerrar igualmente”.
- After a successful close, a confirmation screen: “Conteo terminado, N productos, M con diferencias”, and one next action to Historial. Today the page shows “Sesión cerrada” and the count form stays.
- Remove the `!min-h-12` overrides on this page by using Button.

### Files

- `frontend/src/pages/stock/ConteoPage.tsx`
- `tests/e2e/conteo.spec.ts` — one test per bullet that is still open, including offline → 3 values → online → each saved once → finish → confirmation.
- No migration. No edit to `routes/stock.js` close authorization. A backend test is added only if one does not already cover “user close rejected when a reviewed line is missing” and “user close rejected when `allowPartial` is set”.

### Acceptance

The e2e file is green. Lighthouse mobile accessibility on Conteo ≥ 95.

---

## WP3 — Forms, labels, dialogs

Branch: `cursor/forms-dialogs-b749`

### Files

- `frontend/src/labels/movements.ts` (new) — `salida_manual` → “Salida manual”, and the other movement types the API returns. `StockPage.tsx` prints `m.type` raw today.
- `frontend/src/pages/stock/StockPage.tsx` — use that map, and delete “Cantidades derivadas del ledger de movimientos.”
- `window.confirm` on routed pages:
  - `admin/AjustesPage.tsx` — one discard.
  - `admin/catalogo/CatalogoPage.tsx` — discard, deactivate product, leave while editing.
- Dialog verbs: “Descartar cambios” / “Seguir editando”, “Desactivar producto” / “Cancelar”.
- Every input and select on those pages gets a visible label through Field. Search keeps a visible icon and an `aria-label`.
- `pages/guides/GuideDetailPage.tsx` still has two `window.confirm` calls. The routes redirect home. Do not edit that file.

### Acceptance

- Grep of files imported from `main.tsx`: no `window.confirm`, no `ledger` in JSX.
- Playwright: open a confirm, Escape returns focus to the trigger, the destructive button is the named verb.

---

## WP4 — States and feedback

Branch: `cursor/states-feedback-b749`

Conteo and Historial already pulse a few blocks while loading, and Conteo already has an empty sentence. This PR replaces bare “Cargando…” and paragraph errors on the routed screens:

- `CatalogoPage.tsx`, `AjustesPage.tsx`, `PlanificarPage.tsx` — “Cargando…” becomes Skeleton.
- `CountHistoryPage.tsx` — the “Cargando diferencias…” line becomes Skeleton; the empty “Todavía no hay conteos cerrados.” becomes EmptyState with the next action (back to Conteo).
- Failed loads use ErrorState with a plain sentence and “Reintentar”. No status codes.
- Saves that today print a green sentence (`AjustesHub` “Contraseña actualizada”, catalogue save) use Toast, icon plus text.
- The session gate in `main.tsx` (“Cargando sesión…”) stays a single line. It is not a list.
- Transitions added here follow the `prefers-reduced-motion` rule from WP0.

### Acceptance

- Playwright stubs a failed catalogue load, sees “Reintentar”, then a successful retry.
- Empty historial shows a reason and one action.
- A password change announces through the polite live region.

---

## WP5 — dropped

Recipes are not in the shop. `/recetas` and `/admin/guias` redirect to `/`. The reading view, the 16:9 placeholder, and the step checkboxes are not built. `VideoEmbed.tsx` stays as it is.

---

## Out of scope

A third count frequency, a new migration, rebuilding the shell as three tabs, recipe pages, push notifications, brand restyle, file or folder renames, and any backend change. Stock remains a sum of movements. Solana Auth is not touched.
