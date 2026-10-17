-- Full catalogue: families, suppliers, product links, settings extensions.
-- Does not alter 005/006 semantics; keeps units.abrev, products.unit_base_id, products.img_url.

ALTER TABLE units
  ADD COLUMN IF NOT EXISTS sort_order INT NOT NULL DEFAULT 0;

CREATE TABLE IF NOT EXISTS families (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  name TEXT NOT NULL,
  color_token TEXT NOT NULL DEFAULT 'oliva'
    CHECK (color_token IN ('oliva', 'azulejo', 'teja', 'sol', 'harina')),
  sort_order INT NOT NULL DEFAULT 0,
  is_active BOOLEAN NOT NULL DEFAULT TRUE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  created_by UUID REFERENCES users (id) ON DELETE SET NULL,
  updated_by UUID REFERENCES users (id) ON DELETE SET NULL
);

CREATE UNIQUE INDEX IF NOT EXISTS families_name_unique_lower ON families (lower(trim(name)));

CREATE TABLE IF NOT EXISTS suppliers (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  name TEXT NOT NULL,
  contact_name TEXT,
  phone TEXT,
  email TEXT,
  order_notes TEXT,
  is_active BOOLEAN NOT NULL DEFAULT TRUE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  created_by UUID REFERENCES users (id) ON DELETE SET NULL,
  updated_by UUID REFERENCES users (id) ON DELETE SET NULL
);

CREATE UNIQUE INDEX IF NOT EXISTS suppliers_name_unique_lower ON suppliers (lower(trim(name)));

ALTER TABLE products
  ADD COLUMN IF NOT EXISTS family_id UUID REFERENCES families (id) ON DELETE SET NULL,
  ADD COLUMN IF NOT EXISTS min_stock NUMERIC(12, 3) NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS target_stock NUMERIC(12, 3) NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS notes TEXT;

-- No duplicate lower(trim(name)) in current data → unique.
CREATE UNIQUE INDEX IF NOT EXISTS products_name_unique_lower ON products (lower(trim(name)));

CREATE TABLE IF NOT EXISTS product_suppliers (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  product_id UUID NOT NULL REFERENCES products (id) ON DELETE CASCADE,
  supplier_id UUID NOT NULL REFERENCES suppliers (id) ON DELETE RESTRICT,
  purchase_format TEXT,
  purchase_unit_id UUID REFERENCES units (id) ON DELETE SET NULL,
  conversion_to_base NUMERIC(12, 4) NOT NULL CHECK (conversion_to_base > 0),
  price NUMERIC(12, 2) NOT NULL DEFAULT 0 CHECK (price >= 0),
  purchase_multiple NUMERIC(12, 3) NOT NULL DEFAULT 1 CHECK (purchase_multiple > 0),
  is_preferred BOOLEAN NOT NULL DEFAULT FALSE,
  supplier_sku TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  created_by UUID REFERENCES users (id) ON DELETE SET NULL,
  updated_by UUID REFERENCES users (id) ON DELETE SET NULL,
  UNIQUE (product_id, supplier_id)
);

CREATE UNIQUE INDEX IF NOT EXISTS product_suppliers_one_preferred
  ON product_suppliers (product_id)
  WHERE is_preferred = TRUE;

ALTER TABLE app_settings
  ADD COLUMN IF NOT EXISTS store_name TEXT NOT NULL DEFAULT 'Solana',
  ADD COLUMN IF NOT EXISTS currency TEXT NOT NULL DEFAULT 'EUR',
  ADD COLUMN IF NOT EXISTS default_min_stock NUMERIC(12, 3) NOT NULL DEFAULT 0;
