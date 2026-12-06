-- WP5: append-only log of count / summary emails (Resend or mock).
CREATE TABLE IF NOT EXISTS email_log (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  session_id UUID REFERENCES count_sessions(id) ON DELETE RESTRICT,
  kind TEXT NOT NULL CHECK (kind IN ('count_summary', 'count_correction', 'low_stock_digest')),
  revision INT,
  recipients TEXT[] NOT NULL DEFAULT '{}',
  subject TEXT NOT NULL,
  provider TEXT NOT NULL DEFAULT 'resend',
  provider_message_id TEXT,
  status TEXT NOT NULL CHECK (status IN ('sent', 'skipped', 'failed')),
  error TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS email_log_session_idx ON email_log (session_id, created_at DESC);
CREATE INDEX IF NOT EXISTS email_log_created_idx ON email_log (created_at DESC);
