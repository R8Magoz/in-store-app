-- Conteos y email (round 3): any number of send times per weekday (at most 24), and one email per
-- send time. Nothing destructive: daily_email_times is kept but no longer read or written.

-- Send times per ISO weekday "1" (lunes) to "7" (domingo): a sorted list of "HH:MM".
ALTER TABLE app_settings
  ADD COLUMN IF NOT EXISTS daily_email_slots JSONB;

-- From the old one time per day: a time becomes a one-item list, "Sin email" (null) an empty list.
UPDATE app_settings
SET daily_email_slots = (
  SELECT jsonb_object_agg(
           k::text,
           CASE
             WHEN jsonb_typeof(daily_email_times -> k::text) = 'string'
                  AND (daily_email_times ->> k::text) ~ '^([01][0-9]|2[0-3]):[0-5][0-9]$'
               THEN jsonb_build_array(daily_email_times ->> k::text)
             WHEN daily_email_times IS NULL OR NOT (daily_email_times ? k::text)
               THEN '["22:00"]'::jsonb
             ELSE '[]'::jsonb
           END)
  FROM generate_series(1, 7) AS k
)
WHERE daily_email_slots IS NULL;

ALTER TABLE app_settings
  ALTER COLUMN daily_email_slots SET DEFAULT
    '{"1":["22:00"],"2":["22:00"],"3":["22:00"],"4":["22:00"],"5":["22:00"],"6":["22:00"],"7":["22:00"]}'::jsonb;

UPDATE app_settings SET daily_email_slots = DEFAULT WHERE daily_email_slots IS NULL;

ALTER TABLE app_settings
  ALTER COLUMN daily_email_slots SET NOT NULL;

-- The send time an email belongs to (NULL for late counts, corrections and older rows).
ALTER TABLE email_log
  ADD COLUMN IF NOT EXISTS slot_at TIMESTAMPTZ NULL;

-- "Sin cambios": a send time with nothing new since the previous email of that day.
ALTER TABLE email_log DROP CONSTRAINT IF EXISTS email_log_status_check;
ALTER TABLE email_log
  ADD CONSTRAINT email_log_status_check CHECK (status IN ('sent', 'skipped', 'failed', 'unchanged'));

-- A send time is never emailed twice (a failed one can be retried).
CREATE UNIQUE INDEX IF NOT EXISTS email_log_one_per_slot
  ON email_log (slot_at)
  WHERE slot_at IS NOT NULL AND status <> 'failed';
