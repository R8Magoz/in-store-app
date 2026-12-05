-- Per-line review flag for a count session.
-- Stock quantity stays on the ledger. reviewed only records that the line was confirmed.

ALTER TABLE count_lines
  ADD COLUMN reviewed BOOLEAN NOT NULL DEFAULT FALSE,
  ADD COLUMN reviewed_at TIMESTAMPTZ,
  ADD COLUMN reopened_at TIMESTAMPTZ;
