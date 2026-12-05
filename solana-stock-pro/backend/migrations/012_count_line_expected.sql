-- Snapshot of ledger stock at the moment a count session closes.
-- Not a live stock column: later movements do not rewrite it.

ALTER TABLE count_lines
  ADD COLUMN expected_qty NUMERIC(12, 3);
