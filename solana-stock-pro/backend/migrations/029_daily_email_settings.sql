-- Daily email: on/off switch and send time per ISO weekday ("1" lunes to "7" domingo),
-- "HH:MM" in Europe/Madrid or null for "Sin email". Recipients reuse notify_emails.
ALTER TABLE app_settings
  ADD COLUMN IF NOT EXISTS daily_email_enabled BOOLEAN NOT NULL DEFAULT TRUE,
  ADD COLUMN IF NOT EXISTS daily_email_times JSONB NOT NULL
    DEFAULT '{"1":"22:00","2":"22:00","3":"22:00","4":"22:00","5":"22:00","6":"22:00","7":"22:00"}'::jsonb;
