-- In-app alerts for very low stock and a finished count.
-- 012 is already the expected-quantity snapshot on count lines.

CREATE TABLE IF NOT EXISTS notifications (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  kind TEXT NOT NULL CHECK (kind IN ('low_stock', 'count_closed')),
  product_id UUID REFERENCES products (id) ON DELETE CASCADE,
  session_id UUID REFERENCES count_sessions (id) ON DELETE CASCADE,
  title TEXT NOT NULL,
  body TEXT NOT NULL,
  read_at TIMESTAMPTZ,
  emailed_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_notifications_unread
  ON notifications (created_at DESC)
  WHERE read_at IS NULL;

ALTER TABLE app_settings
  ADD COLUMN IF NOT EXISTS notify_emails TEXT[] NOT NULL DEFAULT '{}';
