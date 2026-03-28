-- Nombre visible para listados y formularios (no sustituye al email como identificador)
ALTER TABLE users ADD COLUMN IF NOT EXISTS full_name VARCHAR(200) NOT NULL DEFAULT '';

UPDATE users SET full_name = trim(split_part(email, '@', 1)) WHERE full_name = '';
