-- Marks catalogue rows and recipes a person has changed.
-- The menu seed refreshes a row only while this stays null.

ALTER TABLE guides
  ADD COLUMN IF NOT EXISTS edited_at TIMESTAMPTZ;

ALTER TABLE products
  ADD COLUMN IF NOT EXISTS edited_at TIMESTAMPTZ;

ALTER TABLE products
  ADD COLUMN IF NOT EXISTS source_key TEXT;

CREATE UNIQUE INDEX IF NOT EXISTS products_source_key_unique
  ON products (source_key)
  WHERE source_key IS NOT NULL;
