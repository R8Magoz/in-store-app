-- Maximum per product ("Máximo (lo que cabe en tienda)"), optional, in the product's unit.
-- Every maximum starts empty; no data is changed. When both are set, max > min.
ALTER TABLE products ADD COLUMN IF NOT EXISTS max_stock NUMERIC(12, 3);

ALTER TABLE products DROP CONSTRAINT IF EXISTS products_max_above_min;
ALTER TABLE products ADD CONSTRAINT products_max_above_min
  CHECK (max_stock IS NULL OR min_stock IS NULL OR max_stock > min_stock);
