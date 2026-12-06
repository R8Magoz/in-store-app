-- Supplier contact extensions for Proveedores directory.
ALTER TABLE suppliers
  ADD COLUMN IF NOT EXISTS website TEXT,
  ADD COLUMN IF NOT EXISTS whatsapp TEXT;
