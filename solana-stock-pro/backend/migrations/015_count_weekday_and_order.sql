-- Walking order + weekday for weekly counts. No count_unit column.

ALTER TABLE products
  ADD COLUMN IF NOT EXISTS count_weekday SMALLINT NULL
    CHECK (count_weekday IS NULL OR (count_weekday >= 0 AND count_weekday <= 6));

ALTER TABLE products
  ADD COLUMN IF NOT EXISTS count_order INT NOT NULL DEFAULT 0;

CREATE INDEX IF NOT EXISTS idx_products_active_count_order
  ON products (is_active, count_order);
