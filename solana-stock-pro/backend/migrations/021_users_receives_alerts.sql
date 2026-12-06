-- Low-stock / count emails go to active admins with receives_alerts = true.
ALTER TABLE users
  ADD COLUMN IF NOT EXISTS receives_alerts BOOLEAN NOT NULL DEFAULT TRUE;
