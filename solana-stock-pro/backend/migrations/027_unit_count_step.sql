-- Step of the + and − buttons on Conteo, per unit ("Paso de + y −" in Ajustes, Unidades y familias).
-- Only 1 or 0.5. Existing kg and L units get 0.5; every other unit gets 1.
-- Typing by hand stays free to one decimal whatever the step.
ALTER TABLE units ADD COLUMN IF NOT EXISTS count_step NUMERIC(3, 1) NOT NULL DEFAULT 1;

ALTER TABLE units DROP CONSTRAINT IF EXISTS units_count_step_allowed;
ALTER TABLE units ADD CONSTRAINT units_count_step_allowed CHECK (count_step IN (0.5, 1));

UPDATE units SET count_step = 0.5 WHERE lower(trim(abrev)) IN ('kg', 'l');
