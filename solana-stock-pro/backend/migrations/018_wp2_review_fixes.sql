-- WP2 review: harden FKs, name snapshots, qty precision, weekly CHECK, count_order backfill.
-- 015/017 already applied on main; this alters them safely for existing DBs.

-- 1) count_order backfill by current name (so order is not all 0)
WITH ordered AS (
  SELECT id, (ROW_NUMBER() OVER (ORDER BY lower(trim(name)), id) - 1)::int AS ord
  FROM products
)
UPDATE products p
SET count_order = o.ord
FROM ordered o
WHERE p.id = o.id;

-- 2) Weekly products must have a weekday — backfill then enforce
UPDATE products
SET count_weekday = 0
WHERE count_frequency = 'weekly' AND count_weekday IS NULL;

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint WHERE conname = 'products_weekly_requires_weekday'
  ) THEN
    ALTER TABLE products
      ADD CONSTRAINT products_weekly_requires_weekday
      CHECK (count_frequency <> 'weekly' OR count_weekday IS NOT NULL);
  END IF;
END $$;

-- 3) Name snapshots for history (never rely on live employee names later)
ALTER TABLE count_sessions
  ADD COLUMN IF NOT EXISTS counted_by_name TEXT;

ALTER TABLE count_corrections
  ADD COLUMN IF NOT EXISTS employee_name TEXT;

-- 4) Quantity precision
ALTER TABLE count_corrections
  ALTER COLUMN old_qty TYPE NUMERIC(12,3),
  ALTER COLUMN new_qty TYPE NUMERIC(12,3);

-- 5) Replace FKs: session/product/employee → ON DELETE RESTRICT
ALTER TABLE count_sessions
  DROP CONSTRAINT IF EXISTS count_sessions_counted_by_employee_id_fkey;

ALTER TABLE count_sessions
  ADD CONSTRAINT count_sessions_counted_by_employee_id_fkey
  FOREIGN KEY (counted_by_employee_id) REFERENCES employees (id) ON DELETE RESTRICT;

ALTER TABLE count_corrections
  DROP CONSTRAINT IF EXISTS count_corrections_session_id_fkey;

ALTER TABLE count_corrections
  ADD CONSTRAINT count_corrections_session_id_fkey
  FOREIGN KEY (session_id) REFERENCES count_sessions (id) ON DELETE RESTRICT;

ALTER TABLE count_corrections
  DROP CONSTRAINT IF EXISTS count_corrections_product_id_fkey;

ALTER TABLE count_corrections
  ADD CONSTRAINT count_corrections_product_id_fkey
  FOREIGN KEY (product_id) REFERENCES products (id) ON DELETE RESTRICT;

ALTER TABLE count_corrections
  DROP CONSTRAINT IF EXISTS count_corrections_employee_id_fkey;

ALTER TABLE count_corrections
  ADD CONSTRAINT count_corrections_employee_id_fkey
  FOREIGN KEY (employee_id) REFERENCES employees (id) ON DELETE RESTRICT;
