-- Supplier purchase orders. Receiving an order appends entrada rows
-- on stock_movements; stock quantity stays derived from the ledger.

CREATE TABLE purchase_orders (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  supplier_id UUID NOT NULL REFERENCES suppliers (id) ON DELETE RESTRICT,
  status TEXT NOT NULL DEFAULT 'enviado'
    CHECK (status IN ('enviado', 'recibido', 'cancelado')),
  notes TEXT,
  total NUMERIC(12, 2) NOT NULL DEFAULT 0 CHECK (total >= 0),
  sent_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  received_at TIMESTAMPTZ,
  cancelled_at TIMESTAMPTZ,
  created_by UUID REFERENCES users (id) ON DELETE SET NULL,
  updated_by UUID REFERENCES users (id) ON DELETE SET NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX idx_purchase_orders_sent ON purchase_orders (sent_at DESC);
CREATE INDEX idx_purchase_orders_supplier ON purchase_orders (supplier_id);

CREATE TABLE purchase_order_lines (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  order_id UUID NOT NULL REFERENCES purchase_orders (id) ON DELETE RESTRICT,
  product_id UUID NOT NULL REFERENCES products (id) ON DELETE RESTRICT,
  supplier_sku TEXT,
  purchase_format TEXT,
  quantity NUMERIC(12, 3) NOT NULL CHECK (quantity > 0),
  unit_price NUMERIC(12, 2) NOT NULL DEFAULT 0 CHECK (unit_price >= 0),
  conversion_to_base NUMERIC(12, 4) NOT NULL CHECK (conversion_to_base > 0),
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX idx_purchase_order_lines_order ON purchase_order_lines (order_id);
