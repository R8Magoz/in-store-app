-- Minimum order in euros per supplier (Admin, Proveedores: "Pedido mínimo (€)"). This is the
-- supplier's order condition, not a product price: products still have no prices. The free
-- text min_order stays as "Otras condiciones" (e.g. "60 kg").
ALTER TABLE suppliers
  ADD COLUMN IF NOT EXISTS min_order_eur NUMERIC(8, 2) NULL;

DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'suppliers_min_order_eur_check') THEN
    ALTER TABLE suppliers
      ADD CONSTRAINT suppliers_min_order_eur_check CHECK (min_order_eur IS NULL OR min_order_eur >= 0);
  END IF;
END $$;
