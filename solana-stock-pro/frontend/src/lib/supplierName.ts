/**
 * A supplier name as shown on screen: hyphens become non-breaking hyphens (U+2011), so
 * "B-Grup" never splits across lines. Display only: the stored name, form values, copied
 * tables and data attributes keep the plain hyphen.
 */
export function supplierDisplay(name: string | null | undefined): string {
  return (name ?? '').replace(/-/g, '‑');
}
