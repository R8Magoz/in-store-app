# Plan: Catálogo completo + Ajustes

Branch: `cursor/stock-catalogo-655c` · One commit per numbered item · No scope creep  
Depends on: brand guide, roles `admin`|`user`, guides (005/006 untouched)

## Context (current)

- `005_catalogue_base.sql`: `units` (name, **abrev**), `products` (name, **unit_base_id**, **img_url**), single-row `app_settings` (allowed_video_hosts). Guides product picker uses `GET /api/units` + `GET /api/products?q=`.
- `catalogue.js` today: read-only units/products for authenticated users.
- Prototype `initialDB` in `docs/prototype/solana-stock-pro-v2.html`: 4 familias, 6 unidades, 2 proveedores, 4 productos, 4 relaciones (preferred). Map `stockActual` → **never stored**; use min/target only.
- Nav placeholders: `/admin/catalogo`, `/admin/directorio`. No `/admin/ajustes` yet. Planificar + Historiales stay placeholders.

## Hard invariants

- Never edit 005/006. Keep column names `units.abrev`, `products.unit_base_id`, `products.img_url`.
- No stock quantity column. Soft delete = `is_active=false`.
- Family `color_token` ∈ brand tokens only (`oliva|azulejo|teja|sol|harina`) — never hex in DB or TSX.
- Guides keep working after migrate+seed twice on empty DB.

---

## Backend

### 1. `migrations/007_catalogue_full.sql`

| Change | Detail |
|--------|--------|
| units | `ADD sort_order INT NOT NULL DEFAULT 0` |
| families | UUID PK, name, color_token CHECK, sort_order, is_active, audit cols; unique `lower(trim(name))` |
| suppliers | UUID PK, name, contact_name, phone, email, order_notes, is_active, audit cols; unique `lower(trim(name))` |
| products | ADD family_id→families, min_stock numeric(12,3) default 0, target_stock numeric(12,3) default 0, notes |
| product_suppliers | product_id, supplier_id, purchase_format, purchase_unit_id→units, conversion_to_base >0, price ≥0, purchase_multiple >0 default 1, is_preferred, supplier_sku; PK or unique (product_id,supplier_id); **partial unique** `WHERE is_preferred` one per product |
| app_settings | ADD store_name default `'Solana'`, currency default `'EUR'`, default_min_stock numeric default 0 |
| products name | If no duplicate `lower(trim(name))` rows → unique index; else keep non-unique + list duplicates in PR |

### 2. `routes/catalogue.js` — full CRUD

Mount already under `/api` (existing). Extend:

- **Units / Families / Suppliers / Products**: list (query: search, familyId, includeInactive), get by id, create, patch, soft-delete.
- **Product suppliers**: `GET/PUT /products/:id/suppliers` (replace set in one transaction) or nested add/remove; preferred swap unsets previous preferred in same TX.
- Auth: GET any authenticated; writes `requireAdmin`.
- Validation Spanish 400/409; every write → `writeAudit`.
- Soft-deleted product still `GET` by id (for guides/history); list defaults to active only unless `?inactive=1`.

### 3. Settings API

- New `routes/settings.js` (or catalogue sibling): `GET /api/settings` (auth), `PATCH /api/settings` (admin).
- Fields: store_name, currency, default_min_stock, allowed_video_hosts. Audited. Keep single-row `id=1`.

### 4. `seed.js` (idempotent)

When not conflicting with AUTH_TEST_MODE path: upsert families (assign color_tokens cycling brand set), units (merge with 005 seeds; add Sacos/Cajas; set sort_order), suppliers, products (by name), product_suppliers from prototype relaciones. Skip stockActual. Safe to run twice.

### 5. Vitest (`backend/test/catalogue.test.js` etc.)

- User role → 403 on every catalogue write + settings PATCH.
- Preferred-supplier swap leaves exactly one preferred.
- Soft-deleted product still resolvable by id.
- Duplicate family name → 409.

---

## Frontend (docs/BRAND.md · Editable* / EditModeBar pattern from guides)

### 6. `/admin/catalogo` — tabs Productos · Familias · Unidades · Proveedores

- Shared: search, family filter (products), Inactivos toggle, “+ Nuevo”.
- **Productos**: list → detail; Editar → inline fields (name, family, base unit, min/target, img URL+preview, notes) + supplier links table (add/remove, preferred radio, format, conversion, price, SKU). Guardar = one PUT (product + links). Cancelar + dirty guard (`useBlocker` if available).
- **Familias / Unidades / Proveedores**: row Editar; drag reorder where `sort_order` exists (PATCH sort batch).

### 7. `/admin/directorio`

Read-only supplier cards: contact, phone/email with copy buttons, list of products they supply (no prices required for card summary — or hide prices for consistency with user portal; admin can see contact only here; product names OK).

### 8. `/admin/ajustes` (admin only)

Form over `/api/settings` with Editar / Guardar / Cancelar. Wire nav item in AdminLayout (admin-visible).

### 9. User portal Productos

Read-only list at `/tienda/productos` (or tab): name, family, unit — **no prices, no suppliers**. Nav link in UserLayout.

### 10. Playwright + screenshots

- E2E: admin creates product with 2 suppliers, swaps preferred, deactivates; user cannot see Editar or prices.
- Screenshots 375 + 1280: each catalog tab, product edit mode, Ajustes.
- CI: `npm run check` + backend tests + E2E green.

---

## Commit map

1. `007_catalogue_full.sql`  
2. Catalogue CRUD routes + wire  
3. Settings GET/PATCH  
4. Seed from prototype  
5. Vitest catalogue/settings  
6. Admin Catálogo UI  
7. Admin Directorio  
8. Admin Ajustes  
9. User Productos list  
10. Playwright + screenshots + PR  

## Risks / checks

- Guides: after 007, `GET /api/products` must still return `unitBaseId`, `imgUrl`, `unitAbrev`.
- Unique products index: query duplicates before creating unique index; document in PR if skipped.
- Preferred partial unique + TX unset other preferreds on write.
- No hex in `frontend/src/**/*.tsx` (family colors via token class names e.g. `bg-oliva`).
