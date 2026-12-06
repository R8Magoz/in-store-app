-- Submit / correction metadata for counts. Ledger stays append-only.

ALTER TABLE count_sessions
  ADD COLUMN IF NOT EXISTS counted_by_employee_id UUID REFERENCES employees (id) ON DELETE SET NULL,
  ADD COLUMN IF NOT EXISTS submitted_at TIMESTAMPTZ,
  ADD COLUMN IF NOT EXISTS email_due_at TIMESTAMPTZ,
  ADD COLUMN IF NOT EXISTS email_sent_at TIMESTAMPTZ,
  ADD COLUMN IF NOT EXISTS email_sent_revision INT,
  ADD COLUMN IF NOT EXISTS revision INT NOT NULL DEFAULT 0;

CREATE TABLE IF NOT EXISTS count_corrections (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  session_id UUID NOT NULL REFERENCES count_sessions (id) ON DELETE CASCADE,
  product_id UUID NOT NULL REFERENCES products (id) ON DELETE CASCADE,
  old_qty NUMERIC NOT NULL,
  new_qty NUMERIC NOT NULL,
  employee_id UUID REFERENCES employees (id) ON DELETE SET NULL,
  created_by UUID REFERENCES users (id) ON DELETE SET NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_count_corrections_session
  ON count_corrections (session_id, created_at);
