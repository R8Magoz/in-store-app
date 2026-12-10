-- Every built email keeps a snapshot (subject, recipients, time, full content) with its log row,
-- so Ajustes and the Panel's Registro can show it exactly as it was.
-- `email_day` is the Madrid day an email belongs to; at most one "no count" email per day.
ALTER TABLE email_log
  ADD COLUMN IF NOT EXISTS snapshot JSONB,
  ADD COLUMN IF NOT EXISTS email_day DATE;

ALTER TABLE email_log DROP CONSTRAINT IF EXISTS email_log_kind_check;
ALTER TABLE email_log
  ADD CONSTRAINT email_log_kind_check
  CHECK (kind IN ('count_summary', 'count_correction', 'low_stock_digest', 'no_count'));

CREATE UNIQUE INDEX IF NOT EXISTS email_log_no_count_once_per_day
  ON email_log (email_day)
  WHERE kind = 'no_count' AND status <> 'failed';
