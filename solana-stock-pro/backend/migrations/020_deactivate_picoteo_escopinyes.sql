-- Soft-deactivate Picoteo Solana guide and Escopinyes product (keep rows).
UPDATE products
SET is_active = FALSE, updated_at = now()
WHERE lower(trim(name)) = lower('Escopinyes al natural')
  AND is_active = TRUE;

UPDATE guides
SET is_active = FALSE, is_published = FALSE, updated_at = now()
WHERE slug = 'picoteo-solana-2-personas'
  AND is_active = TRUE;
