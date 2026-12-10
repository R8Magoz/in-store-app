-- The app no longer uses prices. Supplier-link prices become optional (NULL = no price).
-- No data deleted, no column dropped; the default 0 is removed so new links get NULL.
-- CHECK (price >= 0) stays and lets NULL through.
ALTER TABLE product_suppliers ALTER COLUMN price DROP NOT NULL;
ALTER TABLE product_suppliers ALTER COLUMN price DROP DEFAULT;
