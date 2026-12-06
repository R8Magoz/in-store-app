-- Baseline qty at last submit, so corrections can compute (new − old).
ALTER TABLE count_lines
  ADD COLUMN IF NOT EXISTS submitted_qty NUMERIC(12, 3);
