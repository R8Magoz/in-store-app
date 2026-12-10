-- Compulsory days per product (replaces daily/weekly count frequency).
-- Every active product appears in every count; on its compulsory days it must be saved
-- before sending, on other days it is optional. ISO weekdays, Europe/Madrid:
-- 1 = lunes ... 7 = domingo. An empty array means "always optional".
ALTER TABLE products
  ADD COLUMN IF NOT EXISTS compulsory_days SMALLINT[] NOT NULL DEFAULT '{1,2,3,4,5,6,7}';

ALTER TABLE products DROP CONSTRAINT IF EXISTS products_compulsory_days_check;
ALTER TABLE products
  ADD CONSTRAINT products_compulsory_days_check
  CHECK (compulsory_days <@ ARRAY[1, 2, 3, 4, 5, 6, 7]::SMALLINT[]);

-- Backfill. count_frequency / count_weekday are kept but no longer used.
-- count_weekday follows the Productos screen labels (0 = Lunes ... 6 = Domingo), i.e. what
-- the admin chose, so ISO day = count_weekday + 1.
UPDATE products SET compulsory_days = '{1,2,3,4,5,6,7}'
WHERE count_frequency = 'daily';

UPDATE products SET compulsory_days = ARRAY[(count_weekday + 1)]::SMALLINT[]
WHERE count_frequency = 'weekly' AND count_weekday BETWEEN 0 AND 6;

-- Snapshot of the compulsory set when a count is sent, so Historial and the email stay
-- correct if the product settings change later. NULL for counts sent before this change.
ALTER TABLE count_sessions
  ADD COLUMN IF NOT EXISTS compulsory_product_ids UUID[];
