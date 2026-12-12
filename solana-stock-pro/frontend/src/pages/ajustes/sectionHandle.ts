/** Conteos y email: each section saves through its parent's single Guardar. */
export type SectionHandle = {
  /** Saves the section when it has changes. Resolves to an error message, or null when saved (or nothing to save). */
  save: () => Promise<string | null>;
};

/** Plain JSON comparison of a section's settings, for "changes not saved". */
export function sameSettings(a: unknown, b: unknown): boolean {
  return JSON.stringify(a) === JSON.stringify(b);
}
