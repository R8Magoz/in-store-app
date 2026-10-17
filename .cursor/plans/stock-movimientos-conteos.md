# Plan: Stock ledger + conteos + merma

Branch: `cursor/stock-movimientos-conteos-655c` (from catalogue) · One commit per numbered item · No scope creep  
Depends on: catalogue (`007`) for products/families/units  
Rule: stock is **never** a stored column — only via `product_stock` view / `services/stock.js`

## Context

- Catalogue ships products with `min_stock` / `target_stock` only (no quantity).
- Admin placeholders: Historial de conteos. Tienda portal mentions conteo.
- Brand + Editable patterns already in place; mobile-first for counting.

## Hard invariants

- Grep must show stock reads/writes only through `services/stock.js` + the DB view.
- Append-only movements: no UPDATE/DELETE routes; corrections = opposite movement with `ref`.
- At most one `count_sessions` with `status='abierto'` (partial unique index).
- `closeCountSession`: single TX, `SELECT … FOR UPDATE` on session; diff = counted − **current** stock at close; only counted products get `conteo_ajuste`.

---

## Backend

### 1. `migrations/008_stock_ledger.sql`

| Object | Detail |
|--------|--------|
| `stock_movements` | UUID PK; product_id→products; quantity numeric(12,3) NOT NULL ≠0 (signed, base unit); type CHECK (`inicial`,`conteo_ajuste`,`merma`,`entrada`,`salida_manual`,`consumo_receta`); reason; ref_type/ref_id; occurred_at; created_by; created_at. **No updated_at / no UPDATE path.** |
| `product_stock` view | `LEFT JOIN` products → SUM(movements) GROUP BY product_id; columns `product_id`, `quantity`, `last_movement_at`. Missing movements → 0. |
| `count_sessions` | status CHECK (`abierto`,`cerrado`,`cancelado`); started_by/at; closed_by/at; notes; partial unique on `abierto`. |
| `count_lines` | session_id, product_id, counted_qty ≥0, counted_by/at, note; UNIQUE(session_id, product_id). |

### 2. `services/stock.js` (ONLY stock read/write)

- `getStock(productIds?)` → reads `product_stock`.
- `insertMovement(client, …)` shared insert helper.
- `closeCountSession(id, actor)`: FOR UPDATE session; for each line compute diff vs stock **now**; insert `conteo_ajuste` when ≠0 (`ref_type=count_session`); set `cerrado`; audit. Concurrent second close → 409.

### 3. Routes (`routes/stock.js`)

| Method | Auth | Behaviour |
|--------|------|------------|
| GET `/api/stock` | any | products + stock + min/target + status badge enum |
| GET `/api/stock/:productId/movements` | any | paginated |
| POST `/api/stock/merma` | any | `{productId, quantity>0, reason}` → negative `merma` |
| POST `/api/stock/movements` | admin | `inicial` \| `entrada` \| `salida_manual` + reason |
| Count sessions | POST start (any), PUT lines (any, open), POST close (admin), POST cancel (admin); GET list + detail with expected/counted/diff |

All writes audited; Spanish 400/403/409.

### 4. Seed (AUTH_TEST_MODE / test path only)

One `inicial` movement per seeded catalogue product so stock isn’t empty in demo/test.

### 5. Vitest

- Stock = sum of movements
- Close creates exactly the diffs
- Movement between count and close respected (diff at close time)
- Two concurrent closes → one 409
- User cannot POST `/api/stock/movements`

---

## Frontend

### 6. Stock page (both roles)

List: search + family filter; badges `sin_stock` / `bajo_minimo` / `ok` / `sobre_objetivo`; tap → movement history. Admin: “Nuevo movimiento”.

### 7. Registrar merma (both)

Product picker, qty in base unit, reason select (caducado, roto, error de preparación, otro + text).

### 8. Conteo (both) — mobile-first 375px

Start/continue open session; rows by family; large `inputmode=decimal` (comma ok); unit + preferred purchase hint; autosave lines; progress N/M. Admin: Cerrar with review table (esperado/contado/diff) + confirm.

### 9. Historial de conteos

Replace placeholder with closed sessions list → detail.

### 10. Playwright + screenshots

User counts 3 products; admin closes; stock + history reflect diffs. Screenshots: Stock, Merma, Conteo (mobile), close review. CI green.

## Commit map

1. `008_stock_ledger.sql`  
2. `services/stock.js`  
3. Stock + count routes  
4. Seed inicial (test mode)  
5. Vitest  
6. Stock UI  
7. Merma UI  
8. Conteo UI  
9. Historial conteos  
10. E2E + screenshots + PR  

## Risks

- Close race: rely on FOR UPDATE + status check → 409.
- Never add `stock` / `quantity` column on `products`.
- iOS zoom: inputs `font-size ≥ 16px`.
