-- Collapse roles to admin | user (drop old CHECK first so remaps are allowed)

ALTER TABLE users DROP CONSTRAINT IF EXISTS users_role_check;

UPDATE users SET role = 'admin' WHERE role IN ('super_admin', 'admin');
UPDATE users SET role = 'user' WHERE role = 'tienda';

ALTER TABLE users ADD CONSTRAINT users_role_check CHECK (role IN ('admin', 'user'));
