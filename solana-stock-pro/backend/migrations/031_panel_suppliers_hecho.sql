-- Panel: per-supplier ordering settings (all optional) and the "Hecho" record.

-- Días de reparto (ISO weekdays 1 = lunes ... 7 = domingo, Europe/Madrid; empty = none),
-- Antelación (days of notice, 0 to 7), Hora límite (local time), Cómo se pide and
-- Pedido mínimo (free text, shown as written and never calculated).
ALTER TABLE suppliers
  ADD COLUMN IF NOT EXISTS delivery_days SMALLINT[] NOT NULL DEFAULT '{}',
  ADD COLUMN IF NOT EXISTS lead_days SMALLINT NOT NULL DEFAULT 1,
  ADD COLUMN IF NOT EXISTS cutoff_time TIME NOT NULL DEFAULT '12:00',
  ADD COLUMN IF NOT EXISTS order_method TEXT,
  ADD COLUMN IF NOT EXISTS order_contact TEXT,
  ADD COLUMN IF NOT EXISTS min_order TEXT;

ALTER TABLE suppliers DROP CONSTRAINT IF EXISTS suppliers_lead_days_range;
ALTER TABLE suppliers ADD CONSTRAINT suppliers_lead_days_range CHECK (lead_days BETWEEN 0 AND 7);
ALTER TABLE suppliers DROP CONSTRAINT IF EXISTS suppliers_delivery_days_valid;
ALTER TABLE suppliers ADD CONSTRAINT suppliers_delivery_days_valid
  CHECK (delivery_days <@ ARRAY[1, 2, 3, 4, 5, 6, 7]::smallint[]);
ALTER TABLE suppliers DROP CONSTRAINT IF EXISTS suppliers_order_method_valid;
ALTER TABLE suppliers ADD CONSTRAINT suppliers_order_method_valid
  CHECK (order_method IS NULL OR order_method IN ('portal', 'email', 'telefono', 'whatsapp'));

-- "Hecho": someone ordered from this supplier. No quantities, on purpose.
-- Deshacer deletes the row (until the delivery date).
CREATE TABLE IF NOT EXISTS supplier_orders_done (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  supplier_id UUID NOT NULL REFERENCES suppliers (id) ON DELETE CASCADE,
  done_by UUID REFERENCES users (id) ON DELETE SET NULL,
  done_by_name TEXT NOT NULL,
  done_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  delivery_date DATE NOT NULL
);
CREATE INDEX IF NOT EXISTS supplier_orders_done_supplier_idx
  ON supplier_orders_done (supplier_id, done_at DESC);

-- The first time a count was sent (submitted_at moves with each correction).
ALTER TABLE count_sessions ADD COLUMN IF NOT EXISTS first_submitted_at TIMESTAMPTZ;
UPDATE count_sessions SET first_submitted_at = submitted_at
 WHERE first_submitted_at IS NULL AND submitted_at IS NOT NULL;
