-- "Recibe avisos" decides nothing since the daily email has its own recipient list
-- (Ajustes, Email diario). Drop the column.
ALTER TABLE users DROP COLUMN IF EXISTS receives_alerts;
