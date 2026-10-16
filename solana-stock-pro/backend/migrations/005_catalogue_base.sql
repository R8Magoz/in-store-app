-- Minimal catalogue + settings required by guides (units, products, video hosts).
-- Full catalogue UI may extend these tables later.

CREATE TABLE units (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  name TEXT NOT NULL,
  abrev TEXT NOT NULL,
  is_active BOOLEAN NOT NULL DEFAULT TRUE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  created_by UUID REFERENCES users (id) ON DELETE SET NULL,
  updated_by UUID REFERENCES users (id) ON DELETE SET NULL
);

CREATE UNIQUE INDEX units_name_unique_lower ON units (lower(trim(name)));

CREATE TABLE products (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  name TEXT NOT NULL,
  unit_base_id UUID REFERENCES units (id) ON DELETE SET NULL,
  is_active BOOLEAN NOT NULL DEFAULT TRUE,
  img_url TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  created_by UUID REFERENCES users (id) ON DELETE SET NULL,
  updated_by UUID REFERENCES users (id) ON DELETE SET NULL
);

CREATE INDEX idx_products_name_lower ON products (lower(trim(name)));
CREATE INDEX idx_products_active ON products (is_active);

CREATE TABLE app_settings (
  id INT PRIMARY KEY DEFAULT 1 CHECK (id = 1),
  allowed_video_hosts TEXT[] NOT NULL DEFAULT ARRAY[
    'youtube.com',
    'www.youtube.com',
    'm.youtube.com',
    'youtu.be',
    'vimeo.com',
    'www.vimeo.com',
    'player.vimeo.com'
  ],
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_by UUID REFERENCES users (id) ON DELETE SET NULL
);

INSERT INTO app_settings (id) VALUES (1)
ON CONFLICT (id) DO NOTHING;

INSERT INTO units (name, abrev)
SELECT v.name, v.abrev
FROM (VALUES
  ('Unidades', 'ud'),
  ('Gramos', 'g'),
  ('Kilogramos', 'kg'),
  ('Litros', 'L'),
  ('Mililitros', 'ml')
) AS v(name, abrev)
WHERE NOT EXISTS (
  SELECT 1 FROM units u WHERE lower(trim(u.name)) = lower(trim(v.name))
);
