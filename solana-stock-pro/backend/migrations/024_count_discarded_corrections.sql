-- Corrections discarded when a sent-then-reopened count from a previous day is closed back
-- as sent ("Empezar el conteo de hoy"). Shown in Historial as "Correcciones no enviadas";
-- an admin can apply one later ("Aplicar corrección"). Never emailed.
CREATE TABLE IF NOT EXISTS count_discarded_corrections (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  session_id UUID NOT NULL REFERENCES count_sessions (id) ON DELETE RESTRICT,
  product_id UUID NOT NULL REFERENCES products (id) ON DELETE RESTRICT,
  sent_qty NUMERIC(12, 3) NOT NULL,
  discarded_qty NUMERIC(12, 3) NOT NULL,
  applied_at TIMESTAMPTZ,
  applied_by UUID REFERENCES users (id) ON DELETE SET NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  created_by UUID REFERENCES users (id) ON DELETE SET NULL,
  updated_by UUID REFERENCES users (id) ON DELETE SET NULL
);

CREATE INDEX IF NOT EXISTS idx_count_discarded_corrections_session
  ON count_discarded_corrections (session_id, created_at);
