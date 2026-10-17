-- Append-only stock ledger. Stock quantity is NEVER a column on products —
-- it is derived from stock_movements via the product_stock view.

CREATE TABLE stock_movements (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  product_id UUID NOT NULL REFERENCES products (id) ON DELETE RESTRICT,
  quantity NUMERIC(12, 3) NOT NULL CHECK (quantity <> 0),
  type TEXT NOT NULL CHECK (type IN (
    'inicial',
    'conteo_ajuste',
    'merma',
    'entrada',
    'salida_manual',
    'consumo_receta'
  )),
  reason TEXT,
  ref_type TEXT,
  ref_id UUID,
  occurred_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  created_by UUID REFERENCES users (id) ON DELETE SET NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX idx_stock_movements_product_occurred
  ON stock_movements (product_id, occurred_at DESC);

CREATE INDEX idx_stock_movements_ref
  ON stock_movements (ref_type, ref_id)
  WHERE ref_id IS NOT NULL;

CREATE OR REPLACE VIEW product_stock AS
SELECT
  p.id AS product_id,
  COALESCE(SUM(m.quantity), 0)::NUMERIC(12, 3) AS quantity,
  MAX(m.occurred_at) AS last_movement_at
FROM products p
LEFT JOIN stock_movements m ON m.product_id = p.id
GROUP BY p.id;

CREATE TABLE count_sessions (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  status TEXT NOT NULL DEFAULT 'abierto'
    CHECK (status IN ('abierto', 'cerrado', 'cancelado')),
  started_by UUID REFERENCES users (id) ON DELETE SET NULL,
  started_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  closed_by UUID REFERENCES users (id) ON DELETE SET NULL,
  closed_at TIMESTAMPTZ,
  notes TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE UNIQUE INDEX count_sessions_one_open
  ON count_sessions (status)
  WHERE status = 'abierto';

CREATE TABLE count_lines (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  session_id UUID NOT NULL REFERENCES count_sessions (id) ON DELETE CASCADE,
  product_id UUID NOT NULL REFERENCES products (id) ON DELETE RESTRICT,
  counted_qty NUMERIC(12, 3) NOT NULL CHECK (counted_qty >= 0),
  counted_by UUID REFERENCES users (id) ON DELETE SET NULL,
  counted_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  note TEXT,
  UNIQUE (session_id, product_id)
);

CREATE INDEX idx_count_lines_session ON count_lines (session_id);
