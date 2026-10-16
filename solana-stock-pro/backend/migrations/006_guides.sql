-- Recetas y procedimientos (guías) con pasos, ingredientes y vídeos

CREATE TABLE guide_categories (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  name TEXT NOT NULL,
  sort_order INT NOT NULL DEFAULT 0,
  is_active BOOLEAN NOT NULL DEFAULT TRUE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  created_by UUID REFERENCES users (id) ON DELETE SET NULL,
  updated_by UUID REFERENCES users (id) ON DELETE SET NULL
);

CREATE UNIQUE INDEX guide_categories_name_unique_lower ON guide_categories (lower(trim(name)));

CREATE TABLE videos (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  title TEXT NOT NULL,
  provider TEXT NOT NULL CHECK (provider IN ('youtube', 'vimeo')),
  external_id TEXT NOT NULL,
  start_seconds INT NOT NULL DEFAULT 0,
  description TEXT,
  is_active BOOLEAN NOT NULL DEFAULT TRUE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  created_by UUID REFERENCES users (id) ON DELETE SET NULL,
  updated_by UUID REFERENCES users (id) ON DELETE SET NULL
);

CREATE UNIQUE INDEX videos_provider_external_unique ON videos (provider, external_id);

CREATE TABLE guides (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  type TEXT NOT NULL CHECK (type IN ('receta', 'procedimiento')),
  title TEXT NOT NULL,
  slug TEXT NOT NULL,
  category_id UUID REFERENCES guide_categories (id) ON DELETE SET NULL,
  summary TEXT,
  cover_image_url TEXT,
  prep_minutes INT,
  yield_qty NUMERIC(12, 3),
  yield_unit_id UUID REFERENCES units (id) ON DELETE SET NULL,
  is_published BOOLEAN NOT NULL DEFAULT FALSE,
  is_active BOOLEAN NOT NULL DEFAULT TRUE,
  version INT NOT NULL DEFAULT 1,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  created_by UUID REFERENCES users (id) ON DELETE SET NULL,
  updated_by UUID REFERENCES users (id) ON DELETE SET NULL
);

CREATE UNIQUE INDEX guides_slug_unique ON guides (slug);
CREATE INDEX idx_guides_type ON guides (type);
CREATE INDEX idx_guides_published ON guides (is_published) WHERE is_active = TRUE;

CREATE TABLE guide_ingredients (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  guide_id UUID NOT NULL REFERENCES guides (id) ON DELETE CASCADE,
  product_id UUID REFERENCES products (id) ON DELETE SET NULL,
  free_text_name TEXT,
  quantity NUMERIC(12, 3) NOT NULL DEFAULT 0,
  unit_id UUID REFERENCES units (id) ON DELETE SET NULL,
  notes TEXT,
  sort_order INT NOT NULL DEFAULT 0,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  created_by UUID REFERENCES users (id) ON DELETE SET NULL,
  updated_by UUID REFERENCES users (id) ON DELETE SET NULL,
  CONSTRAINT guide_ingredients_source_xor CHECK (
    (product_id IS NOT NULL AND free_text_name IS NULL)
    OR (product_id IS NULL AND free_text_name IS NOT NULL AND length(trim(free_text_name)) > 0)
  )
);

CREATE INDEX idx_guide_ingredients_guide ON guide_ingredients (guide_id, sort_order);

CREATE TABLE guide_steps (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  guide_id UUID NOT NULL REFERENCES guides (id) ON DELETE CASCADE,
  step_number INT NOT NULL,
  instruction TEXT NOT NULL,
  tip TEXT,
  video_id UUID REFERENCES videos (id) ON DELETE SET NULL,
  timer_seconds INT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  created_by UUID REFERENCES users (id) ON DELETE SET NULL,
  updated_by UUID REFERENCES users (id) ON DELETE SET NULL,
  CONSTRAINT guide_steps_guide_number_unique UNIQUE (guide_id, step_number)
);

CREATE INDEX idx_guide_steps_guide ON guide_steps (guide_id, step_number);

CREATE TABLE guide_videos (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  guide_id UUID NOT NULL REFERENCES guides (id) ON DELETE CASCADE,
  video_id UUID NOT NULL REFERENCES videos (id) ON DELETE CASCADE,
  sort_order INT NOT NULL DEFAULT 0,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  created_by UUID REFERENCES users (id) ON DELETE SET NULL,
  updated_by UUID REFERENCES users (id) ON DELETE SET NULL,
  CONSTRAINT guide_videos_unique UNIQUE (guide_id, video_id)
);

CREATE INDEX idx_guide_videos_guide ON guide_videos (guide_id, sort_order);
