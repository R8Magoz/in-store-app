-- Two counts a day (Admin, Conteos). Off by default: one count a day, as before.
ALTER TABLE app_settings
  ADD COLUMN IF NOT EXISTS dos_conteos_enabled BOOLEAN NOT NULL DEFAULT FALSE,
  ADD COLUMN IF NOT EXISTS conteo_mediodia_desde TEXT NOT NULL DEFAULT '15:00',
  ADD COLUMN IF NOT EXISTS conteo_noche_desde TEXT NOT NULL DEFAULT '20:00',
  ADD COLUMN IF NOT EXISTS dos_conteos_dias SMALLINT[] NOT NULL DEFAULT '{}',
  -- FALSE: compulsory products only in the night count (midday all optional). TRUE: in both.
  ADD COLUMN IF NOT EXISTS obligatorios_mediodia BOOLEAN NOT NULL DEFAULT FALSE;

-- The turn of a count, fixed when it starts: NULL on one-count days.
ALTER TABLE count_sessions
  ADD COLUMN IF NOT EXISTS turno TEXT NULL;

DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'count_sessions_turno_check') THEN
    ALTER TABLE count_sessions
      ADD CONSTRAINT count_sessions_turno_check CHECK (turno IS NULL OR turno IN ('mediodia', 'noche'));
  END IF;
END $$;

-- At most one sent count per Madrid day and turn.
CREATE UNIQUE INDEX IF NOT EXISTS count_sessions_one_sent_per_turn
  ON count_sessions (((started_at AT TIME ZONE 'Europe/Madrid')::date), turno)
  WHERE status = 'cerrado' AND submitted_at IS NOT NULL AND turno IS NOT NULL;
