-- A count session left open from a previous day can be closed as 'abandonado'
-- ("Empezar el conteo de hoy"): no stock movements, no emails, kept in Historial.
ALTER TABLE count_sessions DROP CONSTRAINT IF EXISTS count_sessions_status_check;
ALTER TABLE count_sessions
  ADD CONSTRAINT count_sessions_status_check
  CHECK (status IN ('abierto', 'cerrado', 'cancelado', 'abandonado'));
