-- How often a product is counted in the shop. 011 and 012 are already used
-- by the count-line review flag and the expected-quantity snapshot.

ALTER TABLE products
  ADD COLUMN IF NOT EXISTS count_frequency TEXT NOT NULL DEFAULT 'daily';

ALTER TABLE products DROP CONSTRAINT IF EXISTS products_count_frequency_check;
ALTER TABLE products
  ADD CONSTRAINT products_count_frequency_check
  CHECK (count_frequency IN ('daily', 'weekly'));
