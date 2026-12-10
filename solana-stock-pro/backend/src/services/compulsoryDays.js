/** ISO weekday names (1 = lunes ... 7 = domingo), Europe/Madrid. */
export const DAY_NAMES = ['lunes', 'martes', 'miércoles', 'jueves', 'viernes', 'sábado', 'domingo'];

function joinEs(items) {
  if (items.length <= 1) return items.join('');
  return `${items.slice(0, -1).join(', ')} y ${items[items.length - 1]}`;
}

/**
 * Compulsory days in words: "Obligatorio a diario", "Obligatorio lunes y jueves",
 * "Siempre opcional". Mirrors frontend/src/lib/compulsoryDays.ts.
 */
export function compulsoryDaysText(days) {
  const set = [...new Set((days || []).map(Number))].filter((d) => d >= 1 && d <= 7).sort((a, b) => a - b);
  if (set.length === 0) return 'Siempre opcional';
  if (set.length === 7) return 'Obligatorio a diario';
  return `Obligatorio ${joinEs(set.map((d) => DAY_NAMES[d - 1]))}`;
}
